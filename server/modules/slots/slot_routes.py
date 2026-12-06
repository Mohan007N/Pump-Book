# server/modules/slots/slot_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from server.config import config
from server.database.repositories.pump_repository import pump_repository
from server.middleware.auth import get_optional_user, require_roles
from server.middleware.authorization import assert_pump_access, is_platform_operator
from server.modules.slots.slot_service import slot_service
from server.utils.errors import ForbiddenError, NotFoundError
from server.utils.helpers import normalize_date_iso, now_in_timezone

router = APIRouter(prefix="/slots", tags=["slots"])


class LockSlotRequest(BaseModel):
    pumpId: str
    date: str
    timeWindow: str


@router.get("/{pump_id}")
async def get_slots(
    pump_id: str,
    date: Optional[str] = None,
    user: Any = Depends(get_optional_user),
) -> list[dict[str, Any]]:
    pump = pump_repository.find_by_id(pump_id)
    if not pump:
        raise NotFoundError("Pump station", pump_id)

    if (pump.get("approvalStatus") or "").upper() != "APPROVED":
        if not user or not is_platform_operator(user):
            if not user:
                raise ForbiddenError("Station slots are unavailable until station approval.")
            assert_pump_access(user, pump_id, allow_operator=False)

    pump_tz = (pump or {}).get("timezone") or config.DEFAULT_TIMEZONE
    if date:
        try:
            target_date = normalize_date_iso(date)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    else:
        target_date = now_in_timezone(pump_tz).strftime("%Y-%m-%d")
    return slot_service.get_available_slots(pump_id, target_date)


@router.post("/lock")
async def lock_slot(
    req: LockSlotRequest,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "super_admin", "platform_operator", "admin"))
) -> dict[str, Any]:
    assert_pump_access(user, req.pumpId)
    return slot_service.lock_slot(req.pumpId, req.date, req.timeWindow)
