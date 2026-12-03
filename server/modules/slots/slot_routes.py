# server/modules/slots/slot_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from server.config import config
from server.database.repositories.pump_repository import pump_repository
from server.modules.slots.slot_service import slot_service
from server.middleware.auth import get_optional_user, get_current_user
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
    _user: Any = Depends(get_optional_user),
) -> list[dict[str, Any]]:
    pump = pump_repository.find_by_id(pump_id)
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
    _user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    return slot_service.lock_slot(req.pumpId, req.date, req.timeWindow)
