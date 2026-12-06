# server/websocket/ws_server.py — Authenticated FastAPI WebSocket router on /ws
import asyncio
from datetime import datetime, timezone
import json
from typing import Any, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from server.config import config
from server.database.repositories.user_repository import user_repository
from server.modules.auth.auth_service import auth_service
from server.utils.errors import UnauthorizedError
from server.utils.logger import create_logger
from server.websocket.channels import ClientConnection, manager

log = create_logger("WebSocketServer")
router = APIRouter()


def _extract_ws_token(websocket: WebSocket) -> Optional[str]:
    """Extract JWT from Authorization Bearer header, ?token= query param, or bearer.<jwt> subprotocol."""
    auth_header = websocket.headers.get("authorization") or ""
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token

    query_token = (websocket.query_params.get("token") or "").strip()
    if query_token:
        return query_token

    proto_header = websocket.headers.get("sec-websocket-protocol") or ""
    for item in proto_header.split(","):
        p = item.strip()
        if p.startswith("bearer.") and len(p) > 7:
            return p[7:].strip()

    return None


def _authenticate_ws_token(token: Optional[str]) -> dict[str, Any]:
    """Validate JWT, active status, and single-device session before WebSocket accept."""
    if not token:
        raise UnauthorizedError("Missing WebSocket authentication token.")

    user = dict(auth_service.verify_access_token(token))
    if "userId" in user and "id" not in user:
        user["id"] = user["userId"]
    elif "id" in user and "userId" not in user:
        user["userId"] = user["id"]

    user_id = user.get("userId") or user.get("id")
    db_user = user_repository.find_by_id(str(user_id)) if user_id else None
    if db_user:
        if not db_user.get("isActive", 1):
            raise UnauthorizedError("Account is deactivated.")
        user["role"] = db_user.get("role", user.get("role", "customer"))
        user["pumpId"] = db_user.get("pumpId")

        if config.ENFORCE_SINGLE_DEVICE:
            token_session_id = user.get("sessionId")
            active_session_id = db_user.get("current_session_id")
            if (token_session_id or active_session_id) and token_session_id != active_session_id:
                raise UnauthorizedError("Session terminated or superseded by another login.")

    return user


def _is_ws_origin_allowed(websocket: WebSocket) -> bool:
    """Enforce exact Origin allowlist in production; allow omitted Origin only for non-browser CLI/tests."""
    if not config.is_production:
        return True
    origin = (websocket.headers.get("origin") or "").strip().rstrip("/")
    if not origin:
        return True
    allowed = {o.strip().rstrip("/") for o in config.allowed_origins if o and o.strip() != "*"}
    return origin in allowed


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    if not _is_ws_origin_allowed(websocket):
        log.warn("Rejected WebSocket connection from disallowed origin")
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Origin not allowed")
        return

    token = _extract_ws_token(websocket)
    try:
        user = _authenticate_ws_token(token)
    except UnauthorizedError as exc:
        log.warn("Rejected unauthenticated/invalid WebSocket connection", {"reason": exc.message})
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason=exc.message[:120])
        return
    except Exception:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Authentication failed.")
        return

    await websocket.accept()
    token_exp = user.get("exp")
    client = ClientConnection(websocket, user=user, token_exp=float(token_exp) if token_exp else None)
    manager.add_client(client)

    await websocket.send_text(json.dumps({
        "type": "CONNECTED",
        "message": "FuelSlot WebSocket connected",
        "userId": user.get("userId"),
        "role": user.get("role"),
        "timestamp": datetime.now(timezone.utc).isoformat()
    }))

    try:
        while True:
            raw_msg = await websocket.receive_text()
            if client.is_expired():
                await websocket.send_text(json.dumps({
                    "type": "ERROR",
                    "code": "TOKEN_EXPIRED",
                    "message": "Authentication token expired.",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }))
                await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Token expired")
                break

            try:
                msg = json.loads(raw_msg)
                msg_type = msg.get("type")
                channel = msg.get("channel")

                if msg_type == "subscribe" and channel:
                    allowed, reason = manager.subscribe(client, str(channel))
                    if allowed:
                        await websocket.send_text(json.dumps({
                            "type": "SUBSCRIBED",
                            "channel": str(channel).strip(),
                            "timestamp": datetime.now(timezone.utc).isoformat()
                        }))
                    else:
                        await websocket.send_text(json.dumps({
                            "type": "ERROR",
                            "code": "FORBIDDEN",
                            "channel": str(channel).strip(),
                            "message": reason,
                            "timestamp": datetime.now(timezone.utc).isoformat()
                        }))
                elif msg_type == "unsubscribe" and channel:
                    manager.unsubscribe(client, str(channel))
                    await websocket.send_text(json.dumps({
                        "type": "UNSUBSCRIBED",
                        "channel": str(channel).strip(),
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
