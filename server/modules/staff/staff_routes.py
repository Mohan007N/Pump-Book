# server/modules/staff/staff_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from server.modules.staff.staff_service import staff_service
from server.middleware.auth import get_current_user, require_roles

from server.database.repositories.staff_repository import staff_repository
from server.utils.errors import ForbiddenError, NotFoundError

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
    user: Any = Depends(get_current_user)
) -> list[dict[str, Any]]:
    role = (user.get("role") or "").lower()
    if role == "owner":
        owner_pump = user.get("pumpId")
        if owner_pump:
            if pumpId and pumpId != owner_pump:
                raise ForbiddenError("Access denied: You cannot view staff of another petrol station.")
            pumpId = owner_pump

    elif role == "attendant":
        attendant_pump = user.get("pumpId")
        if attendant_pump:
            if pumpId and pumpId != attendant_pump:
                raise ForbiddenError("Access denied: You cannot view staff of another petrol station.")
            pumpId = attendant_pump

    return staff_service.list_staff(pumpId)


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_staff(
    req: AddStaffRequest,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> dict[str, Any]:
    data = req.model_dump()
    role = (user.get("role") or "").lower()

    if role == "owner":
        owner_pump = user.get("pumpId")
        if owner_pump:
            if data.get("pumpId") and data["pumpId"] != owner_pump:
                raise ForbiddenError("Access denied: You cannot invite staff to another petrol station.")
            data["pumpId"] = owner_pump
        data["invitedBy"] = user.get("userId")

    return staff_service.add_staff(data)


@router.delete("/{staff_id}")
async def remove_staff(
    staff_id: str,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> dict[str, str]:
    role = (user.get("role") or "").lower()
    if role == "owner":
        staff_member = staff_repository.find_by_id(staff_id)
        if not staff_member:
            raise NotFoundError("Staff member", staff_id)
        owner_pump = user.get("pumpId")
        if owner_pump and staff_member.get("pumpId") and staff_member.get("pumpId") != owner_pump:
            raise ForbiddenError("Access denied: You cannot remove staff belonging to another petrol station.")

    return staff_service.remove_staff(staff_id)
