# server/health.py — Enhanced Health, Readiness, and Liveness Probes
from datetime import datetime, timezone
import time
from typing import Any
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
import psutil

from server.config import config
from server.database.connection import get_db
from server.websocket.channels import get_connected_count

router = APIRouter(prefix="/health", tags=["health"])

_start_time = time.time()


def get_uptime_seconds() -> float:
    return round(time.time() - _start_time, 2)


def check_db_health() -> tuple[bool, float, str]:
    start = time.perf_counter()
    try:
        db = get_db()
        cursor = db.execute("SELECT 1")
        cursor.fetchone()
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return True, latency_ms, "connected"
    except Exception as exc:
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return False, latency_ms, str(exc)


@router.get("")
@router.get("/")
async def health_check() -> dict[str, Any]:
    """Comprehensive system health probe."""
    db_ok, db_latency, db_msg = check_db_health()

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

    overall_status = "ok" if db_ok else "degraded"

    return {
        "status": overall_status,
        "service": "FuelSlot Backend API (Python/FastAPI)",
        "version": "2.0.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "uptime": get_uptime_seconds(),
        "database": {
            "status": "healthy" if db_ok else "unhealthy",
            "latencyMs": db_latency,
            "message": db_msg,
        },
        "system": {
            "cpuPercent": cpu_percent,
            "memory": memory_stats,
            "workers": config.WORKERS,
        },
        "wsClients": get_connected_count(),
        "demoMode": config.DEMO_MODE,
        "razorpay": {
            "configured": config.is_razorpay_configured,
            "mode": config.PAYMENT_MODE,
            "currency": config.PAYMENT_CURRENCY,
        },
    }


@router.get("/live")
async def liveness_probe() -> dict[str, str]:
    """Kubernetes / load-balancer liveness probe (checks process is alive)."""
    return {"status": "alive"}


@router.get("/ready")
async def readiness_probe() -> JSONResponse:
    """Kubernetes / load-balancer readiness probe (checks DB connectivity)."""
    db_ok, db_latency, db_msg = check_db_health()

    if db_ok:
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ready",
                "database": "connected",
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
