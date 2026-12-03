# server/modules/staff/staff_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from server.modules.staff.staff_service import staff_service
from server.middleware.auth import get_current_user, require_roles
from server.middleware.authorization import (
    assert_pump_access,
    get_normalized_role,
    get_owner_pump_ids,
    is_platform_operator,
)

from server.database.repositories.staff_repository import staff_repository
from server.utils.errors import ForbiddenError, NotFoundError

router = APIRouter(prefix="/staff", tags=["staff"])


class AddStaffRequest(BaseModel):
    name: str
    email: Optional[str] = None
    username: Optional[str] = None
    phone: Optional[str] = ""
    password: Optional[str] = None
    role: Optional[str] = "Senior Attendant"
    assignedDispenser: Optional[str] = "Bay 1 (Express)"
    shift: Optional[str] = "Morning (06:00 AM – 02:00 PM)"
    status: Optional[str] = "ACTIVE"
    ratings: Optional[float] = 4.8
    pumpId: Optional[str] = None


@router.get("")
async def list_staff(
    pumpId: Optional[str] = None,
    user: Any = Depends(require_roles("owner", "attendant", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    if is_platform_operator(user):
        return staff_service.list_staff(pumpId)

    role = get_normalized_role(user)
    if role == "owner":
        owned = get_owner_pump_ids(user)
        if not owned:
            return []
        if pumpId:
            assert_pump_access(user, pumpId)
            return staff_service.list_staff(pumpId)
        staff_list: list[dict[str, Any]] = []
        for pid in owned:
            staff_list.extend(staff_service.list_staff(pid))
        return staff_list

    if role == "attendant":
        attendant_pump = user.get("pumpId")
        if not attendant_pump:
            raise ForbiddenError("Access denied: You are not assigned to any petrol station.")
        if pumpId and pumpId != attendant_pump:
            raise ForbiddenError("Access denied: You cannot view staff of another petrol station.")
        return staff_service.list_staff(attendant_pump)

    raise ForbiddenError("Access denied.")


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_staff(
    req: AddStaffRequest,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> dict[str, Any]:
    data = req.model_dump()
    if not is_platform_operator(user):
        owned = get_owner_pump_ids(user)
        if not owned:
            raise ForbiddenError("Register and verify ownership of a petrol station before inviting staff.")
        target_pump = data.get("pumpId") or (owned[0] if len(owned) == 1 else None)
        if not target_pump:
            raise ForbiddenError("Specify a station ID you own when adding staff.")
        assert_pump_access(user, target_pump)
        data["pumpId"] = target_pump
        data["invitedBy"] = user.get("userId")

    return staff_service.add_staff(data)


@router.delete("/{staff_id}")
async def remove_staff(
    staff_id: str,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> dict[str, str]:
    staff_member = staff_repository.find_by_id(staff_id)
    if not staff_member:
        raise NotFoundError("Staff member", staff_id)

    if not is_platform_operator(user):
        assert_pump_access(user, str(staff_member.get("pumpId") or ""), allow_operator=False)

    return staff_service.remove_staff(staff_id)
