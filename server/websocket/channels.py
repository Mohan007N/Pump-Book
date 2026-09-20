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

    async def broadcast(self, channel: str, data: dict[str, Any]) -> None:
        payload = {
            "channel": channel,
            **data,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        message = json.dumps(payload)
        dead_clients: list[ClientConnection] = []

        for client in list(self.clients):
            if channel in client.subscriptions or "*" in client.subscriptions:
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
        loop.create_task(manager.broadcast(channel, data))
    except RuntimeError:
        asyncio.run(manager.broadcast(channel, data))


def get_connected_count() -> int:
    return manager.get_connected_count()
