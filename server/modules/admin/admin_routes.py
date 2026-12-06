# server/modules/admin/admin_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from server.modules.admin.admin_service import admin_service
from server.middleware.auth import require_roles

router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_GUARD = require_roles("super_admin", "platform_operator", "admin")


class UpdateUserStatusRequest(BaseModel):
    isActive: bool


@router.get("/metrics")
async def get_metrics(
    _user: Any = Depends(ADMIN_GUARD)
) -> dict[str, Any]:
    return admin_service.get_metrics()


@router.get("/pumps/pending")
async def get_pending_pumps(
    _user: Any = Depends(ADMIN_GUARD)
) -> list[dict[str, Any]]:
    return admin_service.get_pending_pumps()


@router.get("/users")
async def get_users(
    _user: Any = Depends(ADMIN_GUARD)
) -> list[dict[str, Any]]:
    return admin_service.get_all_users()


@router.patch("/users/{user_id}/status")
async def update_user_status(
    user_id: str,
    req: UpdateUserStatusRequest,
    user: dict[str, Any] = Depends(ADMIN_GUARD),
) -> dict[str, Any]:
    return admin_service.set_user_active_status(user_id, req.isActive, user)


@router.get("/staff")
async def get_staff(
    pumpId: Optional[str] = Query(None),
    _user: Any = Depends(ADMIN_GUARD),
) -> list[dict[str, Any]]:
    return admin_service.get_all_staff(pumpId)


@router.get("/payments")
async def list_admin_payments(
    limit: int = Query(200, ge=1, le=500),
    _user: Any = Depends(ADMIN_GUARD),
) -> list[dict[str, Any]]:
    return admin_service.list_payments(limit=limit)


@router.get("/refunds")
async def list_admin_refunds(
    limit: int = Query(200, ge=1, le=500),
    _user: Any = Depends(ADMIN_GUARD),
) -> list[dict[str, Any]]:
    return admin_service.list_refunds(limit=limit)
