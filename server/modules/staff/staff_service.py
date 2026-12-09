# server/modules/staff/staff_service.py
import hashlib
import secrets
from typing import Any, Optional
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.user_repository import user_repository
from server.modules.auth.auth_service import hash_password
from server.utils.errors import ConflictError, NotFoundError, ValidationError
from server.utils.helpers import generate_id


class StaffService:
    @staticmethod
    def list_staff(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        rows = staff_repository.find_all(pump_id)
        for row in rows:
            row.pop("invite_code_hash", None)
        return rows

    @staticmethod
    def add_staff(data: dict[str, Any]) -> dict[str, Any]:
        name = (data.get("name") or "").strip()
        if not name:
            raise ValidationError("Staff name is required")

        email = (data.get("email") or "").strip().lower() or None
        username = (data.get("username") or "").strip().lower() or None
        phone = (data.get("phone") or "").strip()
        password = (data.get("password") or "").strip()
        pump_id = data.get("pumpId")

        if not email and not phone:
            raise ValidationError("Attendant email or phone number is required for invitation")

        invite_code: Optional[str] = None
        invite_code_hash: Optional[str] = None
        created_user_id: Optional[str] = data.get("userId")

        if password:
            if len(password) < 8:
                raise ValidationError("Initial attendant password must be at least 8 characters")
            if not email and not username:
                raise ValidationError("Attendant email or username is required when setting an initial password")
            if email and user_repository.find_by_email(email):
                raise ConflictError("An account with this email already exists")
            if username and user_repository.find_by_username(username):
                raise ConflictError("This username is already taken")

            user_id = generate_id("user")
            user_repository.create({
                "id": user_id,
                "name": name,
                "email": email,
                "username": username or (email.split("@")[0] if email else None),
                "phone": phone,
                "passwordHash": hash_password(password),
                "role": "attendant",
                "pumpId": pump_id,
            })
            created_user_id = user_id
        else:
            # Generate one-time invitation code for attendant self-onboarding
            invite_code = f"FSI-{secrets.token_hex(4).upper()}"
            invite_code_hash = hashlib.sha256(invite_code.encode("utf-8")).hexdigest()

        raw_ratings = data.get("ratings")
        staff = {
            "id": generate_id("staff"),
            "name": name,
            "email": email,
            "phone": phone,
            "role": (data.get("role") or "").strip() or "Attendant",
            "assignedDispenser": (data.get("assignedDispenser") or "").strip() or "Unassigned",
            "shift": (data.get("shift") or "").strip() or "Unassigned",
            "status": data.get("status", "ACTIVE"),
            "ratings": float(raw_ratings) if raw_ratings is not None else 0.0,
            "pumpId": pump_id,
            "invitedBy": data.get("invitedBy"),
            "userId": created_user_id,
            "invite_code_hash": invite_code_hash,
        }
        created = staff_repository.create(staff)
        res = dict(created or staff)
        res.pop("invite_code_hash", None)
        if invite_code:
            res["inviteCode"] = invite_code
        return res

    @staticmethod
    def remove_staff(staff_id: str) -> dict[str, str]:
        success = staff_repository.delete(staff_id)
        if not success:
            raise NotFoundError("Staff member", staff_id)
        return {"message": "Staff member removed successfully"}


staff_service = StaffService()
