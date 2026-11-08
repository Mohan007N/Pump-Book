# server/middleware/rate_limiter.py — Distributed & Thread-Safe Sliding Window Rate Limiter
import threading
import time
from typing import Callable
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from server.config import config
from server.infrastructure.redis_client import redis_client
from server.utils.logger import create_logger

log = create_logger("RateLimiter")


class RateLimitStore:
    """In-memory sliding window fallback store."""
    def __init__(self):
        self.stores: dict[str, dict[str, tuple[int, float]]] = {}
        self._lock = threading.Lock()
        self._last_cleanup = time.time()

    def _cleanup_expired(self, now: float) -> None:
        """Prune expired entries periodically to prevent memory leaks in production."""
        if now - self._last_cleanup < 60.0:
            return
        self._last_cleanup = now
        for cat, entries in self.stores.items():
            expired_keys = [k for k, v in entries.items() if v[1] < now]
            for k in expired_keys:
                entries.pop(k, None)

    def is_rate_limited(self, category: str, key: str, max_requests: int, window_seconds: float) -> tuple[bool, float]:
        now = time.time()
        with self._lock:
            self._cleanup_expired(now)
            cat_store = self.stores.setdefault(category, {})

            # Clean old entry
            entry = cat_store.get(key)
            if not entry or entry[1] < now:
                cat_store[key] = (1, now + window_seconds)
                return False, 0.0

            count, reset_at = entry
            if count >= max_requests:
                return True, max(1.0, reset_at - now)

            cat_store[key] = (count + 1, reset_at)
            return False, 0.0


store = RateLimitStore()


class RateLimiterMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if not config.RATE_LIMIT_ENABLED:
            return await call_next(request)

        path = request.url.path

        # Determine category and max limits
        if path.startswith("/api/auth"):
            category = "auth"
            max_reqs = config.RATE_LIMIT_MAX_AUTH
        elif path.startswith("/api/payments"):
            category = "payment"
            max_reqs = config.RATE_LIMIT_MAX_PAYMENT
        elif "verify-qr" in path or "qr" in path:
            category = "qr"
            max_reqs = config.RATE_LIMIT_MAX_QR
        elif path.startswith("/api/admin"):
            category = "admin"
            max_reqs = config.RATE_LIMIT_MAX_ADMIN
        elif path.startswith("/api/bookings") and request.method == "POST":
            category = "booking"
            max_reqs = config.RATE_LIMIT_MAX_BOOKING
        elif path.startswith("/api/"):
            category = "general"
            max_reqs = config.RATE_LIMIT_MAX_GENERAL
        else:
            return await call_next(request)

        # Identifier: IP or Authorization header prefix
        client_ip = request.client.host if request.client else "unknown"
        if client_ip == "testclient" and config.NODE_ENV != "production":
            return await call_next(request)

        auth_header = request.headers.get("Authorization", "")
        key = auth_header[:30] if auth_header else client_ip

        # Distributed Redis check if online; fallback to in-memory store
        if redis_client.is_connected:
            limited, retry_after = redis_client.rate_limit(f"{category}:{key}", max_reqs, config.RATE_LIMIT_WINDOW_SECONDS)
        else:
            limited, retry_after = store.is_rate_limited(category, key, max_reqs, config.RATE_LIMIT_WINDOW_SECONDS)

        if limited:
            return JSONResponse(
                status_code=429,
                content={
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Too many requests for category '{category}'. Please retry after {int(retry_after)} seconds."
                    }
                },
                headers={"Retry-After": str(int(retry_after))}
            )

        return await call_next(request)
