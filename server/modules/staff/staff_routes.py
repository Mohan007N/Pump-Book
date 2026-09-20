# server/modules/staff/staff_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from server.modules.staff.staff_service import staff_service
from server.middleware.auth import get_current_user, require_roles

router = APIRouter(prefix="/staff", tags=["staff"])


class AddStaffRequest(BaseModel):
    name: str
    phone: Optional[str] = "+91 98400 00000"
    role: Optional[str] = "Senior Attendant"
    assignedDispenser: Optional[str] = "Bay 1 (Express)"
    shift: Optional[str] = "Morning (06:00 AM – 02:00 PM)"
    status: Optional[str] = "ACTIVE"
    ratings: Optional[float] = 4.8
    pumpId: Optional[str] = None


@router.get("")
async def list_staff(
    pumpId: Optional[str] = None,
    _user: Any = Depends(get_current_user)
) -> list[dict[str, Any]]:
    return staff_service.list_staff(pumpId)


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_staff(
    req: AddStaffRequest,
    _user: Any = Depends(require_roles("owner", "admin"))
) -> dict[str, Any]:
    return staff_service.add_staff(req.model_dump())


@router.delete("/{staff_id}")
async def remove_staff(
    staff_id: str,
    _user: Any = Depends(require_roles("owner", "admin"))
) -> dict[str, str]:
    return staff_service.remove_staff(staff_id)
