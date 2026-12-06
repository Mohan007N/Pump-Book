# server/websocket/channels.py — Authenticated, Role-Scoped Distributed WebSocket Broadcast Engine
import asyncio
from datetime import datetime, timezone
import json
import os
import time
import uuid
from typing import Any, Optional, Set
from fastapi import WebSocket

from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.pump_repository import pump_repository
from server.infrastructure.redis_client import redis_client
from server.middleware.authorization import (
    assert_booking_access,
    assert_pump_access,
    get_normalized_role,
    get_owner_pump_ids,
    is_platform_operator,
)
from server.utils.errors import ForbiddenError
from server.utils.logger import create_logger

log = create_logger("WebSocket")

INSTANCE_ID = os.getenv("POD_NAME", os.getenv("HOSTNAME", str(uuid.uuid4())[:8]))
REDIS_WS_CHANNEL = "fuelslot:ws:broadcast"


def authorize_ws_channel(user: Optional[dict[str, Any]], channel: str) -> tuple[bool, str]:
    """
    Enforce strict role-scoped WebSocket channel authorization.
    Deny-by-default for any unrecognized or wildcard channel pattern.
    """
    if not user:
        return False, "Authentication required for channel subscriptions."

    clean = (channel or "").strip()
    if not clean or any(c.isspace() for c in clean):
        return False, "Invalid WebSocket channel name."

    role = get_normalized_role(user)
    uid = str(user.get("userId") or user.get("id") or "")
    is_admin = is_platform_operator(user)

    # 1. Global / wildcard / admin-only channels
    if (
        clean == "*"
        or clean in ("bookings:all", "queue:all", "forecourt:all")
        or clean.startswith("admin:")
        or clean.startswith("verification:")
    ):
        if is_admin:
            return True, "Authorized"
        return False, f"Channel '{clean}' requires Super Admin authorization."

    # 2. Public approved station & fuel price discovery channels
    if clean == "prices:all":
        return True, "Authorized"

    if clean.startswith(("pump:", "pumps:", "slots:")):
        pump_id = clean.split(":", 1)[1].strip()
        if not pump_id or pump_id == "*":
            return False, "Specific station ID is required."
        if is_admin:
            return True, "Authorized"
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            return False, "Station not found or access denied."
        if (pump.get("approvalStatus") or "").upper() == "APPROVED":
            return True, "Authorized"
        try:
            assert_pump_access(user, pump_id, allow_operator=False)
            return True, "Authorized"
        except ForbiddenError:
            return False, "Unapproved station channel access denied."

    # 3. Private station operational channels (forecourt:<pumpId>, queue:<pumpId>)
    if clean.startswith(("forecourt:", "queue:")):
        pump_id = clean.split(":", 1)[1].strip()
        if not pump_id or pump_id == "*":
            return False, "Specific station ID is required."
        if is_admin:
            return True, "Authorized"
        if role == "customer":
            return False, "Customers cannot subscribe to private station operational channels."
        if role == "owner":
            if pump_id in get_owner_pump_ids(user):
                return True, "Authorized"
            return False, "Access denied: Station does not belong to this owner."
        if role == "attendant":
            assigned = user.get("pumpId")
            if assigned and str(assigned) == pump_id:
                return True, "Authorized"
            return False, "Access denied: Attendant is not assigned to this station."
        return False, "Insufficient privileges for station channel."

    # 4. Private booking update channels (booking:<bookingId>)
    if clean.startswith("booking:"):
        booking_id = clean.split(":", 1)[1].strip()
        if not booking_id or booking_id == "*":
            return False, "Specific booking ID is required."
        if is_admin:
            return True, "Authorized"
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            return False, "Booking channel access denied."
        try:
            assert_booking_access(user, booking, allow_station_staff=True)
            return True, "Authorized"
        except ForbiddenError:
            return False, "Access denied: You are not authorized for this booking channel."

    # 5. Personal notification / user channels (user:<userId>, notifications:<userId>)
    if clean.startswith(("user:", "notifications:")):
        target_uid = clean.split(":", 1)[1].strip()
        if is_admin or (uid and target_uid == uid):
            return True, "Authorized"
        return False, "Access denied: Cannot subscribe to another user's private channel."

    return False, f"Subscription to channel '{clean}' is not permitted."


class ClientConnection:
    def __init__(
        self,
        websocket: WebSocket,
        user: Optional[dict[str, Any]] = None,
        token_exp: Optional[float] = None,
    ):
        self.websocket = websocket
        self.user: dict[str, Any] = user or {}
        self.token_exp: Optional[float] = token_exp
        self.subscriptions: Set[str] = set()

    def is_expired(self) -> bool:
        if self.token_exp is None:
            return False
        return time.time() >= float(self.token_exp)

    async def send(self, message: str) -> None:
        await self.websocket.send_text(message)


class ChannelManager:
    def __init__(self):
        self.clients: Set[ClientConnection] = set()
        self._redis_subscribed = False
        self._init_redis_listener()

    def _on_redis_disconnect(self) -> None:
        self._redis_subscribed = False

    def _init_redis_listener(self) -> None:
        if not self._redis_subscribed and redis_client._maybe_reconnect():
            try:
                redis_client.subscribe_async(
                    REDIS_WS_CHANNEL,
                    self._on_redis_message,
                    on_disconnect=self._on_redis_disconnect,
                )
                self._redis_subscribed = True
                log.info(f"Subscribed WebSocket cluster to Redis pub/sub channel: {REDIS_WS_CHANNEL}")
            except Exception as e:
                self._redis_subscribed = False
                log.warn(f"Failed to bind Redis pub/sub for WebSockets: {e}")

    def get_cluster_status(self) -> dict[str, Any]:
        from server.config import config
        if not config.REDIS_ENABLED:
            return {"mode": "local_only", "degraded": False, "subscribed": False}
        connected = bool(redis_client._is_connected and redis_client._client)
        if connected and self._redis_subscribed:
            return {"mode": "distributed", "degraded": False, "subscribed": True}
        return {"mode": "degraded_local_only", "degraded": True, "subscribed": self._redis_subscribed}

    def _on_redis_message(self, _redis_channel: str, message: str) -> None:
        """Handles cross-instance broadcasts received from Redis."""
        try:
            payload = json.loads(message)
            if payload.get("origin") == INSTANCE_ID:
                return

            channel = payload.get("channel")
            data = payload.get("data", {})
            if channel:
                self.broadcast_local_sync(channel, data)
        except Exception as e:
            log.error(f"Error handling Redis WS broadcast message: {e}")

    def add_client(self, client: ClientConnection) -> None:
        self.clients.add(client)
        log.debug("Authenticated WS client connected", {"total": len(self.clients)})
        if not self._redis_subscribed and redis_client.is_connected:
            self._init_redis_listener()

    def remove_client(self, client: ClientConnection) -> None:
        client.subscriptions.clear()
        self.clients.discard(client)
        log.debug("WS client disconnected & cleaned up", {"total": len(self.clients)})

    def subscribe(self, client: ClientConnection, channel: str) -> tuple[bool, str]:
        allowed, reason = authorize_ws_channel(client.user, channel)
        if not allowed:
            return False, reason
        client.subscriptions.add(channel.strip())
        return True, "Authorized"

    def unsubscribe(self, client: ClientConnection, channel: str) -> None:
        client.subscriptions.discard((channel or "").strip())

    def get_connected_count(self) -> int:
        return len(self.clients)

    @staticmethod
    def _get_channel_aliases(channel: str) -> set[str]:
        aliases = {channel}
        if channel.startswith("pump:"):
            aliases.add("pumps:" + channel[5:])
        elif channel.startswith("pumps:"):
            aliases.add("pump:" + channel[6:])
        return aliases

    async def broadcast_local(self, channel: str, data: dict[str, Any]) -> None:
        """Sends payload only to authenticated clients explicitly authorized & subscribed."""
        payload = {
            "channel": channel,
            **data,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        message = json.dumps(payload)
        dead_clients: list[ClientConnection] = []
        aliases = self._get_channel_aliases(channel)

        for client in list(self.clients):
            if client.is_expired():
                dead_clients.append(client)
                continue

            subs = client.subscriptions
            is_admin = is_platform_operator(client.user)
            matched = any(a in subs for a in aliases) or (
                is_admin
                and (
                    "*" in subs
                    or ("forecourt:all" in subs and channel.startswith("forecourt:"))
                    or ("queue:all" in subs and channel.startswith("queue:"))
                    or ("bookings:all" in subs and channel.startswith("booking:"))
                )
            )
            if matched:
                try:
                    await client.send(message)
                except Exception:
                    dead_clients.append(client)

        for dead in dead_clients:
            if dead.is_expired():
                try:
                    await dead.websocket.close(code=1008, reason="Token expired")
                except Exception:
                    pass
            self.remove_client(dead)

    def broadcast_local_sync(self, channel: str, data: dict[str, Any]) -> None:
        try:
            loop = asyncio.get_running_loop()
            task = loop.create_task(self.broadcast_local(channel, data))
            task.add_done_callback(lambda t: t.exception() if not t.cancelled() and t.exception() else None)
        except RuntimeError:
            try:
                asyncio.run(self.broadcast_local(channel, data))
            except Exception as e:
                log.debug(f"Sync local broadcast exception: {e}")

    async def broadcast(self, channel: str, data: dict[str, Any]) -> None:
        """Broadcasts event across all cluster instances via Redis Pub/Sub, plus locally."""
        await self.broadcast_local(channel, data)
        if not self._redis_subscribed:
            self._init_redis_listener()

        if redis_client._is_connected and redis_client._client:
            try:
                cluster_payload = json.dumps({
                    "channel": channel,
                    "data": data,
                    "origin": INSTANCE_ID,
                    "timestamp": datetime.now(timezone.utc).isoformat()
                })
                redis_client.publish(REDIS_WS_CHANNEL, cluster_payload)
            except Exception as e:
                log.debug(f"Redis WS publish error: {e}")
        else:
            from server.config import config
            if config.REDIS_ENABLED:
                log.warn(
                    "WebSocket cluster broadcast degraded (local-only): Redis pub/sub offline",
                    {"channel": channel},
                )


manager = ChannelManager()


def ws_broadcast(channel: str, data: dict[str, Any]) -> None:
    """Synchronous or async-compatible broadcast helper with cluster support."""
    try:
        loop = asyncio.get_running_loop()
        task = loop.create_task(manager.broadcast(channel, data))
        task.add_done_callback(lambda t: t.exception() if not t.cancelled() and t.exception() else None)
    except RuntimeError:
        try:
            asyncio.run(manager.broadcast(channel, data))
        except Exception as e:
            log.error(f"Failed in sync broadcast fallback for {channel}: {str(e)}")


def get_connected_count() -> int:
    return manager.get_connected_count()


def get_cluster_broadcast_status() -> dict[str, Any]:
    return manager.get_cluster_status()
