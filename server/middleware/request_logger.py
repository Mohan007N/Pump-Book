# server/middleware/request_logger.py — Structured request logging & correlation ID middleware
import time
from typing import Callable
import uuid
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from server.utils.logger import create_logger

log = create_logger("HTTP")


class RequestLoggerMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        request_id = (request.headers.get("x-request-id") or "").strip()[:64] or uuid.uuid4().hex[:12]
        request.state.request_id = request_id
        start_time = time.time()
        response = await call_next(request)
        duration_ms = int((time.time() - start_time) * 1000)
        response.headers["X-Request-ID"] = request_id

        meta = {
            "requestId": request_id,
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
            "duration": f"{duration_ms}ms",
            "ip": request.client.host if request.client else "unknown",
        }

        if response.status_code >= 400:
            log.warn(f"{request.method} {request.url.path} {response.status_code}", meta)
        else:
            log.info(f"{request.method} {request.url.path} {response.status_code}", meta)

        return response
