# server/middleware/rate_limiter.py — In-memory sliding window rate limiter
import time
from typing import Callable
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from server.config import config


class RateLimitStore:
    def __init__(self):
        self.stores: dict[str, dict[str, tuple[int, float]]] = {}

    def is_rate_limited(self, category: str, key: str, max_requests: int, window_seconds: float) -> tuple[bool, float]:
        now = time.time()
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
        path = request.url.path

        # Determine category and max limits
        if path.startswith("/api/auth"):
            category = "auth"
            max_reqs = config.RATE_LIMIT_MAX_AUTH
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
        auth_header = request.headers.get("Authorization", "")
        key = auth_header[:30] if auth_header else client_ip

        limited, retry_after = store.is_rate_limited(category, key, max_reqs, config.RATE_LIMIT_WINDOW_SECONDS)
        if limited:
            return JSONResponse(
                status_code=429,
                content={
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Too many requests. Please retry after {int(retry_after)} seconds."
                    }
                },
                headers={"Retry-After": str(int(retry_after))}
            )

        return await call_next(request)
