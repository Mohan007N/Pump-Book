# server/modules/settlements/settlement_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends
from server.modules.settlements.settlement_service import settlement_service
from server.middleware.auth import require_roles

from server.utils.errors import ForbiddenError

router = APIRouter(prefix="/settlements", tags=["settlements"])


@router.get("")
async def list_settlements(
    pumpId: Optional[str] = None,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    role = (user.get("role") or "").lower()
    if role == "owner":
        owner_pump = user.get("pumpId")
        if owner_pump:
            if pumpId and pumpId != owner_pump:
                raise ForbiddenError("Access denied: You cannot view settlements of another petrol station.")
            pumpId = owner_pump
    return settlement_service.list_settlements(pumpId)
