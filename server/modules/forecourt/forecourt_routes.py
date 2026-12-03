# server/modules/forecourt/forecourt_routes.py — REST API for Forecourt Dispatcher & Outbox Control
from typing import Any, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from server.modules.forecourt.forecourt_service import forecourt_service
from server.infrastructure.outbox_service import outbox_service
from server.jobs.outbox_processor import process_outbox_events
from server.middleware.auth import require_roles
from server.middleware.authorization import assert_pump_access

router = APIRouter(prefix="/forecourt", tags=["forecourt"])


class BayActionRequest(BaseModel):
    action: str  # MAINTENANCE | EMERGENCY_STOP | RELEASE | START_FUELING | COMPLETE_FUELING | ASSIGN_BOOKING
    bookingId: Optional[str] = None
    notes: Optional[str] = None


class BayTelemetryRequest(BaseModel):
    flowRate: Optional[float] = None
    dispensedLitres: Optional[float] = None
    dispensedAmount: Optional[float] = None
    nozzleStatus: Optional[str] = None


@router.get("/bays/{pump_id}")
async def get_station_bays(
    pump_id: str,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    """Returns real-time forecourt bays, occupied cars, dispenser flow, and turnaround SLA timers."""
    assert_pump_access(user, pump_id)
    return forecourt_service.get_station_bays(pump_id)


@router.get("/kpis/{pump_id}")
async def get_forecourt_kpis(
    pump_id: str,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "admin", "platform_operator"))
) -> dict[str, Any]:
    """Returns high-level forecourt performance indicators (throughput, turnaround, occupancy)."""
    assert_pump_access(user, pump_id)
    return forecourt_service.get_forecourt_kpis(pump_id)


@router.post("/bays/{pump_id}/{bay_id}/action")
async def dispatch_bay_action(
    pump_id: str,
    bay_id: str,
    req: BayActionRequest,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "admin", "platform_operator"))
) -> dict[str, Any]:
    """Station manager action: maintenance lock, emergency stop, assign vehicle, or release bay."""
    assert_pump_access(user, pump_id)
    payload = {"bookingId": req.bookingId, "notes": req.notes}
    return forecourt_service.dispatch_bay_action(pump_id, bay_id, req.action, payload)


@router.post("/bays/{pump_id}/{bay_id}/telemetry")
async def update_bay_telemetry(
    pump_id: str,
    bay_id: str,
    req: BayTelemetryRequest,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "admin", "platform_operator"))
) -> dict[str, Any]:
    """Pushes live nozzle/flow meter telemetry updates and broadcasts via WebSocket."""
    assert_pump_access(user, pump_id)
    return forecourt_service.update_bay_telemetry(
        pump_id=pump_id,
        bay_id=bay_id,
        flow_rate=req.flowRate,
        dispensed_litres=req.dispensedLitres,
        dispensed_amount=req.dispensedAmount,
        nozzle_status=req.nozzleStatus
    )


# ─── Outbox Worker Control Endpoints (Platform Operator only) ─

@router.get("/outbox/status")
async def get_outbox_status(
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> dict[str, Any]:
    """Returns status metrics of the transactional outbox worker."""
    stats = outbox_service.get_stats()
    return {
        "stats": stats,
        "workerStatus": "ACTIVE_CRON",
        "intervalSeconds": 5
    }


@router.get("/outbox/events")
async def get_recent_outbox_events(
    limit: int = 20,
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> list[dict[str, Any]]:
    """Returns recent outbox events for live audit stream."""
    return outbox_service.get_recent_events(limit=limit)


@router.post("/outbox/flush")
async def flush_outbox_events(
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> dict[str, Any]:
    """Force flushes pending outbox events directly to WebSockets and message queue."""
    processed = process_outbox_events()
    return {
        "success": True,
        "processedCount": processed,
        "message": f"Successfully flushed {processed} outbox events"
    }
