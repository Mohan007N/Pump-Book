# server/middleware/metrics.py — Prometheus Metrics Exporter
import time
from typing import Callable
from fastapi import APIRouter, Response
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from server.websocket.channels import get_connected_count

# ─── Prometheus Metric Definitions ──────────────────────────
HTTP_REQUESTS_TOTAL = Counter(
    "fuelslot_http_requests_total",
    "Total HTTP requests handled by FuelSlot backend",
    ["method", "path", "status"]
)

HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "fuelslot_http_request_duration_seconds",
    "Latency distribution of HTTP requests",
    ["method", "path"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0)
)

BOOKING_TRANSACTIONS_TOTAL = Counter(
    "fuelslot_bookings_total",
    "Total booking lifecycle transactions",
    ["status"]
)

PAYMENT_TRANSACTIONS_TOTAL = Counter(
    "fuelslot_payments_total",
    "Total payment gateway operations",
    ["status", "method"]
)

ACTIVE_WS_CONNECTIONS = Gauge(
    "fuelslot_active_ws_connections",
    "Current active WebSocket client connections across the instance"
)

CIRCUIT_BREAKER_STATE = Gauge(
    "fuelslot_circuit_breaker_state",
    "Current state of circuit breakers (0=CLOSED, 1=HALF_OPEN, 2=OPEN)",
    ["service"]
)


class PrometheusMetricsMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Ignore metrics endpoint itself to prevent metric noise
        if request.url.path == "/metrics":
            return await call_next(request)

        start_time = time.perf_counter()
        method = request.method
        path = request.url.path

        # Normalize high-cardinality paths
        normalized_path = path
        if "/bookings/FS-" in path:
            normalized_path = "/api/bookings/{id}"
        elif "/pumps/pump-" in path:
            normalized_path = "/api/pumps/{id}"
        elif "/staff/stf-" in path:
            normalized_path = "/api/staff/{id}"

        response = await call_next(request)

        duration = time.perf_counter() - start_time
        status_code = str(response.status_code)

        HTTP_REQUESTS_TOTAL.labels(method=method, path=normalized_path, status=status_code).inc()
        HTTP_REQUEST_DURATION_SECONDS.labels(method=method, path=normalized_path).observe(duration)
        ACTIVE_WS_CONNECTIONS.set(get_connected_count())

        return response


metrics_router = APIRouter(tags=["Observability"])


@metrics_router.get("/metrics", include_in_schema=False)
def metrics():
    """Prometheus scraping endpoint."""
    from server.utils.circuit_breaker import all_circuit_breakers

    # Update circuit breaker gauges
    state_map = {"CLOSED": 0, "HALF_OPEN": 1, "OPEN": 2}
    for cb in all_circuit_breakers:
        CIRCUIT_BREAKER_STATE.labels(service=cb.name).set(state_map.get(cb.state.value, 0))

    ACTIVE_WS_CONNECTIONS.set(get_connected_count())
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
