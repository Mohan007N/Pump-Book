# server/database/repositories/notification_repository.py
from typing import Any, Optional
from server.database.connection import get_db


def deserialize_notification(row: Any) -> dict[str, Any]:
    data = dict(row)
    data["read"] = bool(data.get("read", 0))
    return data


class NotificationRepository:
    @staticmethod
    def find_all(user_id: Optional[str] = None) -> list[dict[str, Any]]:
        if user_id:
            cursor = get_db().execute(
                "SELECT * FROM notifications WHERE userId = ? OR userId IS NULL ORDER BY timestamp DESC",
                (user_id,)
            )
        else:
            cursor = get_db().execute("SELECT * FROM notifications ORDER BY timestamp DESC")
        return [deserialize_notification(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_id(notif_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM notifications WHERE id = ?", (notif_id,))
        row = cursor.fetchone()
        return deserialize_notification(row) if row else None

    @staticmethod
    def create(n: dict[str, Any]) -> dict[str, Any]:
        db = get_db()
        db.execute("""
            INSERT INTO notifications (id, userId, title, message, timestamp, read, type, bookingId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            n["id"], n.get("userId"), n["title"], n["message"],
            n["timestamp"], 1 if n.get("read") else 0,
            n.get("type", "system"), n.get("bookingId")
        ))
        db.commit()
        return {**n, "read": bool(n.get("read", False))}

    @staticmethod
    def mark_as_read(notif_id: str) -> bool:
        db = get_db()
        cursor = db.execute("UPDATE notifications SET read = 1 WHERE id = ?", (notif_id,))
        db.commit()
        return cursor.rowcount > 0

    @staticmethod
    def mark_all_as_read(user_id: Optional[str] = None) -> bool:
        db = get_db()
        if user_id:
            cursor = db.execute("UPDATE notifications SET read = 1 WHERE userId = ? OR userId IS NULL", (user_id,))
        else:
            cursor = db.execute("UPDATE notifications SET read = 1")
        db.commit()
        return cursor.rowcount > 0

    @staticmethod
    def unread_count(user_id: Optional[str] = None) -> int:
        if user_id:
            cursor = get_db().execute(
                "SELECT COUNT(*) as count FROM notifications WHERE read = 0 AND (userId = ? OR userId IS NULL)",
                (user_id,)
            )
        else:
            cursor = get_db().execute("SELECT COUNT(*) as count FROM notifications WHERE read = 0")
        return cursor.fetchone()["count"]


notification_repository = NotificationRepository()
