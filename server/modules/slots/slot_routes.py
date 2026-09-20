# server/modules/slots/slot_routes.py
from datetime import datetime
from typing import Any, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from server.modules.slots.slot_service import slot_service
from server.middleware.auth import get_optional_user, get_current_user

router = APIRouter(prefix="/slots", tags=["slots"])


class LockSlotRequest(BaseModel):
    pumpId: str
    date: str
    timeWindow: str


@router.get("/{pump_id}")
async def get_slots(
    pump_id: str,
    date: Optional[str] = None,
    _user: Any = Depends(get_optional_user)
) -> list[dict[str, Any]]:
    target_date = date or datetime.now().strftime("%Y-%m-%d")
    return slot_service.get_available_slots(pump_id, target_date)


@router.post("/lock")
async def lock_slot(
    req: LockSlotRequest,
    _user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    return slot_service.lock_slot(req.pumpId, req.date, req.timeWindow)
