# server/websocket/channels.py — Channel definitions and WebSocket broadcast helpers
import asyncio
from datetime import datetime, timezone
import json
from typing import Any, Set
from fastapi import WebSocket
from server.utils.logger import create_logger

log = create_logger("WebSocket")


class ClientConnection:
    def __init__(self, websocket: WebSocket):
        self.websocket = websocket
        self.subscriptions: Set[str] = set()

    async def send(self, message: str) -> None:
        await self.websocket.send_text(message)


class ChannelManager:
    def __init__(self):
        self.clients: Set[ClientConnection] = set()

    def add_client(self, client: ClientConnection) -> None:
        self.clients.add(client)
        log.debug("Client connected", {"total": len(self.clients)})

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

    async def broadcast(self, channel: str, data: dict[str, Any]) -> None:
        payload = {
            "channel": channel,
            **data,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        message = json.dumps(payload)
        dead_clients: list[ClientConnection] = []
        aliases = self._get_channel_aliases(channel)

        for client in list(self.clients):
            if "*" in client.subscriptions or any(a in client.subscriptions for a in aliases):
                try:
                    await client.send(message)
                except Exception:
                    dead_clients.append(client)

        for dead in dead_clients:
            self.remove_client(dead)


manager = ChannelManager()


def ws_broadcast(channel: str, data: dict[str, Any]) -> None:
    """Synchronous or async-compatible broadcast helper."""
    try:
        loop = asyncio.get_running_loop()
        task = loop.create_task(manager.broadcast(channel, data))
        # Protect against unhandled task exceptions
        task.add_done_callback(lambda t: t.exception() if not t.cancelled() and t.exception() else None)
    except RuntimeError:
        try:
            asyncio.run(manager.broadcast(channel, data))
        except Exception as e:
            log.error(f"Failed in sync broadcast fallback for {channel}: {str(e)}")


def get_connected_count() -> int:
    return manager.get_connected_count()
