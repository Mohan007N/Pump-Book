# server/websocket/channels.py — Distributed WebSocket & Redis Pub/Sub Broadcast Engine
import asyncio
from datetime import datetime, timezone
import json
import os
import uuid
from typing import Any, Set
from fastapi import WebSocket

from server.config import config
from server.infrastructure.redis_client import redis_client
from server.utils.logger import create_logger

log = create_logger("WebSocket")

INSTANCE_ID = os.getenv("POD_NAME", os.getenv("HOSTNAME", str(uuid.uuid4())[:8]))
REDIS_WS_CHANNEL = "fuelslot:ws:broadcast"


class ClientConnection:
    def __init__(self, websocket: WebSocket):
        self.websocket = websocket
        self.subscriptions: Set[str] = set()

    async def send(self, message: str) -> None:
        await self.websocket.send_text(message)


class ChannelManager:
    def __init__(self):
        self.clients: Set[ClientConnection] = set()
        self._redis_subscribed = False
        self._init_redis_listener()

    def _init_redis_listener(self) -> None:
        if redis_client.is_connected and not self._redis_subscribed:
            try:
                redis_client.subscribe_async(REDIS_WS_CHANNEL, self._on_redis_message)
                self._redis_subscribed = True
                log.info(f"Subscribed WebSocket cluster to Redis pub/sub channel: {REDIS_WS_CHANNEL}")
            except Exception as e:
                log.warn(f"Failed to bind Redis pub/sub for WebSockets: {e}")

    def _on_redis_message(self, _redis_channel: str, message: str) -> None:
        """Handles cross-instance broadcasts received from Redis."""
        try:
            payload = json.loads(message)
            # Avoid re-processing messages originated by this same instance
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
        log.debug("Client connected", {"total": len(self.clients)})
        if not self._redis_subscribed and redis_client.is_connected:
            self._init_redis_listener()

    def remove_client(self, client: ClientConnection) -> None:
        self.clients.discard(client)
        log.debug("Client disconnected", {"total": len(self.clients)})

    def subscribe(self, client: ClientConnection, channel: str) -> None:
        client.subscriptions.add(channel)
        log.debug(f"Client subscribed to {channel}")

    def unsubscribe(self, client: ClientConnection, channel: str) -> None:
        client.subscriptions.discard(channel)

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
        """Sends payload directly to clients connected to this instance."""
        payload = {
            "channel": channel,
            **data,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        message = json.dumps(payload)
        dead_clients: list[ClientConnection] = []
        aliases = self._get_channel_aliases(channel)

        for client in list(self.clients):
            subs = client.subscriptions
            matched = (
                "*" in subs
                or any(a in subs for a in aliases)
                or ("forecourt:all" in subs and channel.startswith("forecourt:"))
                or ("queue:all" in subs and channel.startswith("queue:"))
                or ("bookings:all" in subs and channel.startswith("booking:"))
            )
            if matched:
                try:
                    await client.send(message)
                except Exception:
                    dead_clients.append(client)

        for dead in dead_clients:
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
        # 1. Local delivery
        await self.broadcast_local(channel, data)

        # 2. Multi-instance cluster delivery via Redis
        if redis_client.is_connected:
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
