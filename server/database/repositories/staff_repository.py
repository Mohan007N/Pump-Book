# server/database/repositories/staff_repository.py
from typing import Any, Optional
from server.database.connection import get_db


class StaffRepository:
    @staticmethod
    def find_all(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        if pump_id:
            cursor = get_db().execute("SELECT * FROM staff WHERE pumpId = ? ORDER BY name ASC", (pump_id,))
        else:
            cursor = get_db().execute("SELECT * FROM staff ORDER BY name ASC")
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_id(staff_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM staff WHERE id = ?", (staff_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_phone(phone: str) -> Optional[dict[str, Any]]:
        cleaned = "".join(c for c in phone if c.isdigit())[-10:]
        if not cleaned:
            return None
        cursor = get_db().execute("SELECT * FROM staff")
        for row in cursor.fetchall():
            p_clean = "".join(c for c in row["phone"] if c.isdigit())[-10:]
            if p_clean == cleaned:
                return dict(row)
        return None

    @staticmethod
    def create(staff: dict[str, Any]) -> Optional[dict[str, Any]]:
        db = get_db()
        # Check if invitedBy and userId columns exist
        cursor = db.execute("PRAGMA table_info(staff)")
        columns = [row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()]
        has_invited = "invitedBy" in columns
        has_user = "userId" in columns

        if has_invited and has_user:
            db.execute("""
                INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings, pumpId, invitedBy, userId)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                staff["id"], staff["name"], staff["phone"], staff["role"],
                staff["assignedDispenser"], staff["shift"],
                staff.get("status", "ACTIVE"), staff.get("ratings", 4.5),
                staff.get("pumpId"), staff.get("invitedBy"), staff.get("userId")
            ))
        else:
            db.execute("""
                INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings, pumpId)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                staff["id"], staff["name"], staff["phone"], staff["role"],
                staff["assignedDispenser"], staff["shift"],
                staff.get("status", "ACTIVE"), staff.get("ratings", 4.5),
                staff.get("pumpId")
            ))
        db.commit()
        return StaffRepository.find_by_id(staff["id"])

    @staticmethod
    def delete(staff_id: str) -> bool:
        db = get_db()
        cursor = db.execute("DELETE FROM staff WHERE id = ?", (staff_id,))
        db.commit()
        return cursor.rowcount > 0

    @staticmethod
    def count() -> int:
        cursor = get_db().execute("SELECT COUNT(*) as count FROM staff")
        return cursor.fetchone()["count"]


staff_repository = StaffRepository()
