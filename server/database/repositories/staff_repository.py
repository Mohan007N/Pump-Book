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
        cleaned = "".join(c for c in (phone or "") if c.isdigit())[-10:]
        if not cleaned:
            return None
        cursor = get_db().execute("SELECT * FROM staff")
        for row in cursor.fetchall():
            p_clean = "".join(c for c in (row["phone"] or "") if c.isdigit())[-10:]
            if p_clean == cleaned:
                return dict(row)
        return None

    @staticmethod
    def find_by_email(email: str) -> Optional[dict[str, Any]]:
        norm = (email or "").strip().lower()
        if not norm:
            return None
        cursor = get_db().execute("SELECT * FROM staff WHERE LOWER(email) = ?", (norm,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_invite_code_hash(code_hash: str) -> Optional[dict[str, Any]]:
        if not code_hash:
            return None
        cursor = get_db().execute("SELECT * FROM staff WHERE invite_code_hash = ?", (code_hash,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_invitation(email: Optional[str] = None, phone: Optional[str] = None) -> Optional[dict[str, Any]]:
        if email:
            by_email = StaffRepository.find_by_email(email)
            if by_email:
                return by_email
        if phone:
            return StaffRepository.find_by_phone(phone)
        return None

    @staticmethod
    def update_invite_link(staff_id: str, user_id: str, clear_invite_code: bool = True) -> None:
        db = get_db()
        if clear_invite_code:
            db.execute("UPDATE staff SET userId = ?, invite_code_hash = NULL WHERE id = ?", (user_id, staff_id))
        else:
            db.execute("UPDATE staff SET userId = ? WHERE id = ?", (user_id, staff_id))
        db.commit()

    @staticmethod
    def create(staff: dict[str, Any]) -> Optional[dict[str, Any]]:
        db = get_db()
        cursor = db.execute("PRAGMA table_info(staff)")
        columns = {str(row["name"] if isinstance(row, dict) else row[1]).lower() for row in cursor.fetchall()}
        has_invited = "invitedby" in columns
        has_user = "userid" in columns
        has_email = "email" in columns
        has_invite_code = "invite_code_hash" in columns

        if has_invited and has_user and has_email and has_invite_code:
            db.execute("""
                INSERT INTO staff (id, name, email, phone, role, assignedDispenser, shift, status, ratings, pumpId, invitedBy, userId, invite_code_hash)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                staff["id"], staff["name"], (staff.get("email") or "").strip().lower() or None,
                staff["phone"], staff["role"],
                staff["assignedDispenser"], staff["shift"],
                staff.get("status", "ACTIVE"), staff.get("ratings", 4.5),
                staff.get("pumpId"), staff.get("invitedBy"), staff.get("userId"),
                staff.get("invite_code_hash"),
            ))
        elif has_invited and has_user:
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
