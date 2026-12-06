# server/middleware/rate_limiter.py — Distributed & Thread-Safe Sliding Window Rate Limiter
import hashlib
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
    """In-memory sliding window fallback store (used when Redis is disabled/offline)."""
    def __init__(self):
        self.stores: dict[str, dict[str, list[float]]] = {}
        self._lock = threading.Lock()
        self._last_cleanup = time.time()

    def _cleanup_expired(self, now: float, window_seconds: float) -> None:
        """Prune expired entries periodically to prevent memory leaks."""
        if now - self._last_cleanup < 60.0:
            return
        self._last_cleanup = now
        cutoff = now - window_seconds
        for cat, entries in self.stores.items():
            empty_keys = []
            for k, timestamps in entries.items():
                fresh = [t for t in timestamps if t > cutoff]
                if fresh:
                    entries[k] = fresh
                else:
                    empty_keys.append(k)
            for k in empty_keys:
                entries.pop(k, None)

    def is_rate_limited(self, category: str, key: str, max_requests: int, window_seconds: float) -> tuple[bool, float]:
        now = time.time()
        cutoff = now - window_seconds
        with self._lock:
            self._cleanup_expired(now, window_seconds)
            cat_store = self.stores.setdefault(category, {})
            timestamps = [t for t in cat_store.get(key, []) if t > cutoff]

            if len(timestamps) >= max_requests:
                oldest = timestamps[0]
                retry_after = max(1.0, (oldest + window_seconds) - now)
                cat_store[key] = timestamps
                return True, retry_after

            timestamps.append(now)
            cat_store[key] = timestamps
            return False, 0.0


store = RateLimitStore()


def resolve_rate_limit_identity(request: Request) -> str:
    """
    Resolve a safe, isolated rate-limit key without logging or truncating raw JWT strings.
    - Verified active JWT -> stable user key `user:<userId>` (falls back to SHA-256 token digest if userId absent).
    - Missing / invalid / expired / revoked token -> unauthenticated client IP key `ip:<client_ip>`.
    """
    client_ip = (request.client.host if request.client else "") or "unknown"
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return f"ip:{client_ip}"

    token = auth_header[7:].strip()
    if not token:
        return f"ip:{client_ip}"

    try:
        from server.modules.auth.auth_service import auth_service
        from server.database.repositories.user_repository import user_repository

        claims = auth_service.verify_access_token(token)
        user_id = claims.get("userId") or claims.get("id")
        if user_id:
            db_user = user_repository.find_by_id(str(user_id))
            if db_user:
                if not db_user.get("isActive", 1):
                    return f"ip:{client_ip}"
                if config.ENFORCE_SINGLE_DEVICE:
                    token_sid = claims.get("sessionId")
                    active_sid = db_user.get("current_session_id")
                    if (token_sid or active_sid) and token_sid != active_sid:
                        return f"ip:{client_ip}"
            return f"user:{user_id}"

        # Safe fallback digest (never raw prefix) only if token cryptographically verified
        token_digest = hashlib.sha256(token.encode("utf-8")).hexdigest()[:16]
        return f"tok:{token_digest}"
    except Exception:
        # Invalid, malformed, or expired token never receives an authenticated user bucket
        return f"ip:{client_ip}"


def _classify_request(path: str, method: str) -> tuple[str, int] | None:
    """Map endpoint path (including /api/v1/ aliases) to rate-limit category and ceiling."""
    norm_path = path.replace("/api/v1/", "/api/", 1) if path.startswith("/api/v1/") else path

    if norm_path.startswith("/api/auth"):
        return "auth", config.RATE_LIMIT_MAX_AUTH
    if norm_path.startswith("/api/payments") or norm_path.startswith("/api/refunds"):
        return "payment", config.RATE_LIMIT_MAX_PAYMENT
    if norm_path == "/api/bookings/verify" or "verify-qr" in norm_path or "/qr" in norm_path:
        return "qr", config.RATE_LIMIT_MAX_QR
    if norm_path.startswith("/api/admin") or norm_path.startswith("/api/super-admin"):
        return "admin", config.RATE_LIMIT_MAX_ADMIN
    if norm_path == "/api/bookings" and method == "POST":
        return "booking", config.RATE_LIMIT_MAX_BOOKING
    if norm_path.startswith("/api/"):
        return "general", config.RATE_LIMIT_MAX_GENERAL
    return None


SENSITIVE_RATE_LIMIT_CATEGORIES = {"auth", "payment", "booking", "qr", "admin"}
_degraded_log_lock = threading.Lock()
_last_degraded_log_ts = 0.0


def _compute_degraded_limit(max_reqs: int, category: str) -> int:
    """
    When distributed Redis is unreachable in production, tighten security-sensitive
    per-worker limits proportionally to worker count so multi-worker deployments do
    not multiply effective brute-force or abuse quotas.
    """
    if category in SENSITIVE_RATE_LIMIT_CATEGORIES:
        divisor = max(2, int(config.WORKERS or 2))
        return max(1, (max_reqs + divisor - 1) // divisor)
    return max_reqs


class RateLimiterMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        global _last_degraded_log_ts
        if not config.RATE_LIMIT_ENABLED:
            return await call_next(request)

        classification = _classify_request(request.url.path, request.method.upper())
        if not classification:
            return await call_next(request)
        category, max_reqs = classification

        client_ip = (request.client.host if request.client else "") or "unknown"
        if client_ip == "testclient" and config.NODE_ENV != "production":
            return await call_next(request)

        key = resolve_rate_limit_identity(request)
        mode_header = "local"

        # Attempt distributed Redis sliding-window rate limit when enabled
        if config.REDIS_ENABLED and redis_client._maybe_reconnect() and redis_client._client:
            limited, retry_after = redis_client.rate_limit(
                f"{category}:{key}", max_reqs, config.RATE_LIMIT_WINDOW_SECONDS
            )
            mode_header = "distributed" if redis_client._is_connected else "degraded-local"
        else:
            effective_max = (
                _compute_degraded_limit(max_reqs, category)
                if (config.REDIS_ENABLED and config.is_production)
                else max_reqs
            )
            if config.REDIS_ENABLED and config.is_production:
                mode_header = "degraded-local"
                now = time.time()
                with _degraded_log_lock:
                    if now - _last_degraded_log_ts >= 60.0:
                        _last_degraded_log_ts = now
                        log.warn(
                            "Redis unavailable in production: applying restrictive local rate-limit fallback",
                            {"category": category, "perWorkerCap": effective_max},
                        )
            limited, retry_after = store.is_rate_limited(
                category, key, effective_max, config.RATE_LIMIT_WINDOW_SECONDS
            )

        if limited:
            return JSONResponse(
                status_code=429,
                content={
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Too many requests for category '{category}'. Please retry after {int(retry_after)} seconds.",
                    }
                },
                headers={"Retry-After": str(int(retry_after)), "X-RateLimit-Mode": mode_header},
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Mode"] = mode_header
        return response
