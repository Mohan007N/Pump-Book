# server/modules/settlements/settlement_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends
from server.modules.settlements.settlement_service import settlement_service
from server.middleware.auth import require_roles

router = APIRouter(prefix="/settlements", tags=["settlements"])


@router.get("")
async def list_settlements(
    pumpId: Optional[str] = None,
    _user: Any = Depends(require_roles("owner", "admin"))
) -> list[dict[str, Any]]:
    return settlement_service.list_settlements(pumpId)
