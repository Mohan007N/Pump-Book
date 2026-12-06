# server/modules/notifications/notification_routes.py
from typing import Any
from fastapi import APIRouter, Depends
from server.modules.notifications.notification_service import notification_service
from server.database.repositories.notification_repository import notification_repository
from server.middleware.auth import get_current_user
from server.middleware.authorization import is_platform_operator
from server.utils.errors import ForbiddenError, NotFoundError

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
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, str]:
    notif = notification_repository.find_by_id(notif_id)
    if not notif:
        raise NotFoundError("Notification", notif_id)
    owner_uid = notif.get("userId")
    requester_uid = str(user.get("userId") or user.get("id") or "")
    if not is_platform_operator(user):
        if not owner_uid or str(owner_uid) != requester_uid:
            raise ForbiddenError("Access denied: Cannot modify another user's or system notification.")
    notification_service.mark_as_read(notif_id)
    return {"message": "Notification marked as read"}


@router.post("/read-all")
async def mark_all_read(
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, str]:
    notification_service.mark_all_as_read(user.get("userId"))
    return {"message": "All notifications marked as read"}
