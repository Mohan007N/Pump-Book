# server/modules/notifications/notification_service.py
from datetime import datetime
from typing import Any, Optional
from server.database.repositories.notification_repository import notification_repository
from server.utils.helpers import generate_id


class NotificationService:
    @staticmethod
    def list_notifications(user_id: Optional[str] = None) -> list[dict[str, Any]]:
        return notification_repository.find_all(user_id)

    @staticmethod
    def create_notification(data: dict[str, Any]) -> dict[str, Any]:
        return notification_repository.create({
            "id": generate_id("notif"),
            "userId": data.get("userId"),
            "title": data["title"],
            "message": data["message"],
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": data.get("type", "system"),
            "bookingId": data.get("bookingId")
        })

    @staticmethod
    def mark_as_read(notif_id: str) -> bool:
        return notification_repository.mark_as_read(notif_id)

    @staticmethod
    def mark_all_as_read(user_id: Optional[str] = None) -> bool:
        return notification_repository.mark_all_as_read(user_id)

    @staticmethod
    def unread_count(user_id: Optional[str] = None) -> int:
        return notification_repository.unread_count(user_id)


notification_service = NotificationService()
