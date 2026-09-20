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
    def create(staff: dict[str, Any]) -> Optional[dict[str, Any]]:
        db = get_db()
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
