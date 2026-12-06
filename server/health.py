# server/health.py — Enterprise Health, Readiness, and Liveness Probes
from datetime import datetime, timezone
import time
from typing import Any
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
import psutil

from server.config import config
from server.database.connection import check_db_health, get_pool_stats
from server.infrastructure.redis_client import redis_client
from server.infrastructure.rabbitmq_client import rabbitmq_client
from server.utils.circuit_breaker import all_circuit_breakers
from server.websocket.channels import get_cluster_broadcast_status, get_connected_count

router = APIRouter(prefix="/health", tags=["health"])

_start_time = time.time()


def get_uptime_seconds() -> float:
    return round(time.time() - _start_time, 2)


@router.get("")
@router.get("/")
async def health_check() -> dict[str, Any]:
    """Comprehensive system health and infrastructure probe."""
    db_ok, db_latency, db_msg = check_db_health()
    redis_ok, redis_latency, redis_msg = redis_client.check_health()
    rmq_ok, rmq_latency, rmq_msg = rabbitmq_client.check_health()

    # System resource metrics via psutil
    try:
        vm = psutil.virtual_memory()
        memory_stats = {
            "percent": vm.percent,
            "totalMb": round(vm.total / (1024 * 1024), 1),
            "availableMb": round(vm.available / (1024 * 1024), 1),
        }
    except Exception:
        memory_stats = {"status": "unavailable"}

    try:
        cpu_percent = psutil.cpu_percent(interval=None)
    except Exception:
        cpu_percent = 0.0

    cb_statuses = {cb.name: cb.get_status() for cb in all_circuit_breakers}
    overall_status = "ok" if db_ok else "degraded"

    return {
        "status": overall_status,
        "service": "FuelSlot Backend API (Python/FastAPI)",
        "version": "2.0.0",
        "environment": config.APP_ENV,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "uptime": get_uptime_seconds(),
        "database": {
            "status": "healthy" if db_ok else "unhealthy",
            "engine": "PostgreSQL" if config.is_postgres else "SQLite (WAL)",
            "latencyMs": db_latency,
            "message": db_msg,
            "pool": get_pool_stats(),
        },
        "redis": {
            "status": "healthy" if redis_ok else "offline",
            "latencyMs": redis_latency,
            "message": redis_msg,
        },
        "rabbitmq": {
            "status": "healthy" if rmq_ok else "offline",
            "latencyMs": rmq_latency,
            "message": rmq_msg,
        },
        "circuitBreakers": cb_statuses,
        "system": {
            "cpuPercent": cpu_percent,
            "memory": memory_stats,
            "workers": config.WORKERS,
        },
        "wsClients": get_connected_count(),
        "wsCluster": get_cluster_broadcast_status(),
        "demoMode": config.DEMO_MODE,
        "razorpay": {
            "configured": config.is_razorpay_configured,
            "mode": config.PAYMENT_MODE,
            "currency": config.PAYMENT_CURRENCY,
        },
    }


@router.get("/live")
async def liveness_probe() -> dict[str, str]:
    """
    Kubernetes / load-balancer liveness probe.
    Tests ONLY that the application process is alive.
    NEVER depends on database connectivity, ensuring that a transient database
    hiccup does not cause Kubernetes to kill and continuously restart healthy pods.
    """
    return {"status": "alive"}


@router.get("/ready")
async def readiness_probe() -> JSONResponse:
    """
    Kubernetes / load-balancer readiness probe.
    Verifies that the API instance can safely accept live user traffic by
    confirming connectivity to the authoritative database.
    """
    db_ok, db_latency, db_msg = check_db_health()

    if db_ok:
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ready",
                "database": "connected",
                "engine": "PostgreSQL" if config.is_postgres else "SQLite (WAL)",
                "latencyMs": db_latency,
            },
        )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "status": "not_ready",
            "database": "disconnected",
            "error": db_msg,
        },
    )
