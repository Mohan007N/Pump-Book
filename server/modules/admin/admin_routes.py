# server/modules/admin/admin_routes.py
from typing import Any
from fastapi import APIRouter, Depends
from server.modules.admin.admin_service import admin_service
from server.middleware.auth import require_roles

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/metrics")
async def get_metrics(
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> dict[str, Any]:
    return admin_service.get_metrics()


@router.get("/pumps/pending")
async def get_pending_pumps(
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> list[dict[str, Any]]:
    return admin_service.get_pending_pumps()


@router.get("/users")
async def get_users(
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> list[dict[str, Any]]:
    return admin_service.get_all_users()
