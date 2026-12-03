# server/modules/settlements/settlement_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends
from server.modules.settlements.settlement_service import settlement_service
from server.middleware.auth import require_roles
from server.middleware.authorization import assert_pump_access, get_owner_pump_ids, is_platform_operator

router = APIRouter(prefix="/settlements", tags=["settlements"])


@router.get("")
async def list_settlements(
    pumpId: Optional[str] = None,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    if is_platform_operator(user):
        return settlement_service.list_settlements(pumpId)

    owned = get_owner_pump_ids(user)
    if not owned:
        return []
    if pumpId:
        assert_pump_access(user, pumpId)
        return settlement_service.list_settlements(pumpId)

    items: list[dict[str, Any]] = []
    for pid in owned:
        items.extend(settlement_service.list_settlements(pid))
    items.sort(key=lambda s: s.get("date") or "", reverse=True)
    return items
