# server/modules/notifications/notification_routes.py
from typing import Any
from fastapi import APIRouter, Depends
from server.modules.notifications.notification_service import notification_service
from server.middleware.auth import get_current_user

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
async def list_notifications(
    user: dict[str, Any] = Depends(get_current_user)
) -> list[dict[str, Any]]:
    return notification_service.list_notifications(user.get("userId"))


@router.get("/unread-count")
async def unread_count(
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, int]:
    return {"count": notification_service.unread_count(user.get("userId"))}


@router.patch("/{notif_id}/read")
async def mark_read(
    notif_id: str,
    _user: Any = Depends(get_current_user)
) -> dict[str, str]:
    notification_service.mark_as_read(notif_id)
    return {"message": "Notification marked as read"}


@router.post("/read-all")
async def mark_all_read(
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, str]:
    notification_service.mark_all_as_read(user.get("userId"))
    return {"message": "All notifications marked as read"}
