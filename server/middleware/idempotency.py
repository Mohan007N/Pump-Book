# server/middleware/idempotency.py — HTTP Idempotency Key Middleware & Service
from datetime import datetime, timezone, timedelta
import hashlib
import json
from typing import Callable, Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse

from server.config import config
from server.database.connection import get_db
from server.infrastructure.redis_client import redis_client
from server.utils.logger import create_logger

log = create_logger("Idempotency")


class IdempotencyService:
    @staticmethod
    def get_cached_response(key: str) -> Optional[dict]:
        # 1. Try Redis cache first (sub-millisecond)
        if redis_client.is_connected:
            cached = redis_client.get_json(f"idempotency:{key}")
            if cached:
                return cached

        # 2. Try DB fallback
        try:
            db = get_db()
            now = datetime.now(timezone.utc).isoformat()
            cursor = db.execute(
                "SELECT * FROM idempotency_keys WHERE key = ? AND expiresAt > ?",
                (key, now)
            )
            row = cursor.fetchone()
            if row:
                data = {
                    "statusCode": row["statusCode"],
                    "responseBody": json.loads(row["responseBody"]) if row["responseBody"] else {},
                    "scope": row["scope"],
                }
                # Backfill Redis
                if redis_client.is_connected:
                    redis_client.set_json(f"idempotency:{key}", data, ex=config.IDEMPOTENCY_EXPIRY_SECONDS)
                return data
        except Exception as e:
            log.warn(f"Error checking idempotency table for key {key}: {e}")

        return None

    @staticmethod
    def store_response(
        key: str,
        scope: str,
        path: str,
        status_code: int,
        response_body: dict,
        request_hash: Optional[str] = None
    ) -> None:
        now = datetime.now(timezone.utc)
        expires_at = (now + timedelta(seconds=config.IDEMPOTENCY_EXPIRY_SECONDS)).isoformat()
        now_str = now.isoformat()
        body_json = json.dumps(response_body)

        data = {
            "statusCode": status_code,
            "responseBody": response_body,
            "scope": scope,
        }

        # 1. Store in Redis
        if redis_client.is_connected:
            redis_client.set_json(f"idempotency:{key}", data, ex=config.IDEMPOTENCY_EXPIRY_SECONDS)

        # 2. Store in Database
        try:
            db = get_db()
            db.execute(
                """
                INSERT INTO idempotency_keys (
                    key, scope, requestPath, requestHash, statusCode, responseBody, createdAt, expiresAt
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET
                    scope = excluded.scope,
                    requestPath = excluded.requestPath,
                    requestHash = excluded.requestHash,
                    statusCode = excluded.statusCode,
                    responseBody = excluded.responseBody,
                    createdAt = excluded.createdAt,
                    expiresAt = excluded.expiresAt
                """,
                (key, scope, path, request_hash or "", status_code, body_json, now_str, expires_at)
            )
            if hasattr(db, "commit"):
                db.commit()
            log.debug(f"Stored idempotent response for key: {key}")
        except Exception as e:
            log.warn(f"Failed to record idempotency key {key}: {e}")


idempotency_service = IdempotencyService()


class IdempotencyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        idempotency_key = request.headers.get("Idempotency-Key") or request.headers.get("X-Idempotency-Key")

        # Idempotency is applied to state-mutating methods when an idempotency key is provided
        if not idempotency_key or request.method not in ("POST", "PUT", "PATCH", "DELETE"):
            return await call_next(request)

        clean_key = idempotency_key.strip()
        cached = idempotency_service.get_cached_response(clean_key)
        if cached:
            log.info(f"Replaying cached idempotent response for key: {clean_key}")
            return JSONResponse(
                status_code=cached["statusCode"],
                content=cached["responseBody"],
                headers={
                    "X-Idempotent-Replay": "true",
                    "X-Idempotency-Key": clean_key,
                }
            )

        # Execute downstream route handler
        response = await call_next(request)

        # Cache only successful / deterministic responses (2xx and 4xx, not 5xx transient crashes)
        if response.status_code < 500:
            # Starlette response body streaming wrapper
            body = b""
            async for chunk in response.body_iterator:
                body += chunk

            try:
                parsed_json = json.loads(body.decode("utf-8"))
                path = request.url.path
                scope = path.split("/")[2] if len(path.split("/")) > 2 else "general"

                idempotency_service.store_response(
                    key=clean_key,
                    scope=scope,
                    path=path,
                    status_code=response.status_code,
                    response_body=parsed_json,
                )
            except Exception:
                pass

            return Response(
                content=body,
                status_code=response.status_code,
                headers=dict(response.headers),
                media_type=response.media_type,
            )

        return response
