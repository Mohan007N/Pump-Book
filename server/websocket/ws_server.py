# server/websocket/ws_server.py — FastAPI WebSocket router on /ws
import asyncio
from datetime import datetime, timezone
import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from server.websocket.channels import manager, ClientConnection
from server.utils.logger import create_logger

log = create_logger("WebSocketServer")
router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    client = ClientConnection(websocket)
    manager.add_client(client)

    # Send welcome handshake
    await websocket.send_text(json.dumps({
        "type": "CONNECTED",
        "message": "FuelSlot WebSocket connected",
        "timestamp": datetime.now(timezone.utc).isoformat()
    }))

    try:
        while True:
            raw_msg = await websocket.receive_text()
            try:
                msg = json.loads(raw_msg)
                msg_type = msg.get("type")
                channel = msg.get("channel")

                if msg_type == "subscribe" and channel:
                    manager.subscribe(client, channel)
                    await websocket.send_text(json.dumps({
                        "type": "SUBSCRIBED",
                        "channel": channel,
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }))
                elif msg_type == "unsubscribe" and channel:
                    manager.unsubscribe(client, channel)
                    await websocket.send_text(json.dumps({
                        "type": "UNSUBSCRIBED",
                        "channel": channel,
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }))
                elif msg_type == "ping":
                    await websocket.send_text(json.dumps({
                        "type": "pong",
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }))
            except json.JSONDecodeError:
                pass
    except (WebSocketDisconnect, asyncio.CancelledError):
        pass
    finally:
        manager.remove_client(client)
