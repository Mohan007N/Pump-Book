# server/modules/auth/otp_service.py — Phone OTP generation, verification, and user auto-provisioning
from datetime import datetime, timezone
import random
import time
from typing import Any, Optional
from server.config import config
from server.database.repositories.user_repository import user_repository
from server.modules.auth.auth_service import (
    generate_access_token,
    generate_refresh_token,
    hash_password,
)
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.pump_repository import pump_repository
from server.utils.errors import ValidationError, UnauthorizedError, ForbiddenError
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("OtpService")

# In-memory store: phone -> (otp, expiry_timestamp)
_otp_store: dict[str, tuple[str, float]] = {}


def clean_phone(phone: str) -> str:
    cleaned = phone.strip().replace(" ", "").replace("-", "")
    if cleaned.startswith("+91"):
        cleaned = cleaned[3:]
    elif cleaned.startswith("0"):
        cleaned = cleaned[1:]
    return cleaned


class OtpService:
    @staticmethod
    def send_otp(phone: str) -> dict[str, Any]:
        cleaned = clean_phone(phone)
        if len(cleaned) != 10 or not cleaned.isdigit():
            raise ValidationError("Please enter a valid 10-digit mobile number")

        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"

        # In demo/dev mode, or if standard test, generate 6 digits (fixed 123456 or random)
        otp = "123456" if config.DEMO_MODE else f"{random.randint(100000, 999999)}"
        expiry = time.time() + 300  # 5 minutes

        _otp_store[cleaned] = (otp, expiry)
        log.info(f"OTP generated for {full_phone}: {otp}")

        return {
            "success": True,
            "message": f"OTP sent to {full_phone}",
            "phone": full_phone,
            "demoOtp": otp,
            "expiresIn": 300,
        }

    @staticmethod
    def verify_otp(
        phone: str,
        otp: str,
        name: Optional[str] = None,
        portal: Optional[str] = None
    ) -> dict[str, Any]:
        cleaned = clean_phone(phone)
        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"
        entered_otp = otp.strip()
        portal_norm = (portal or "customer").lower().strip()

        stored = _otp_store.get(cleaned)

        # Allow 123456 as universal fallback in demo mode
        is_valid = False
        if config.DEMO_MODE and entered_otp == "123456":
            is_valid = True
        elif stored:
            stored_otp, expiry = stored
            if time.time() > expiry:
                _otp_store.pop(cleaned, None)
                raise UnauthorizedError("OTP has expired. Please request a new one.")
            if stored_otp == entered_otp:
                is_valid = True

        if not is_valid:
            raise UnauthorizedError("Invalid OTP. Please check the 6-digit code.")

        # OTP verified, remove from store
        _otp_store.pop(cleaned, None)

        # ─── ATTENDANT PORTAL VERIFICATION ──────────────────────────
        # Attendants must be invited by an authorized pump station owner
        assigned_staff_record = None
        if portal_norm == "attendant":
            assigned_staff_record = staff_repository.find_by_phone(full_phone)
            # Also check demo attendant phone
            if not assigned_staff_record and cleaned in ("9840012345", "9840012001"):
                assigned_staff_record = staff_repository.find_by_id("staff-001") or {
                    "id": "staff-001",
                    "name": "Ramesh Babu",
                    "phone": full_phone,
                    "pumpId": "pump-hp-annanagar",
                    "role": "Senior Attendant"
                }

            if not assigned_staff_record:
                # Check if existing user has attendant role and pumpId
                existing_user = user_repository.find_by_phone(full_phone)
                if not (existing_user and existing_user.get("role") == "attendant" and existing_user.get("pumpId")):
                    raise ForbiddenError(
                        "Mobile number is not registered as an attendant. "
                        "Please ask your petrol pump station owner to send you an invitation."
                    )

        # Look up existing user
        user = user_repository.find_by_phone(full_phone)
        is_new = False

        if not user:
            # Also check if cleaned phone digits match
            for u in user_repository.find_all():
                if clean_phone(u.get("phone", "")) == cleaned:
                    user = u
                    break

        # Determine role and pumpId
        if not user:
            is_new = True
            user_id = generate_id("user")

            if portal_norm == "attendant":
                role = "attendant"
                pump_id = assigned_staff_record.get("pumpId", "pump-hp-annanagar") if assigned_staff_record else "pump-hp-annanagar"
                display_name = (assigned_staff_record.get("name") if assigned_staff_record else None) or name or f"Attendant ({cleaned[-4:]})"
                email = f"attendant_{cleaned[-4:]}@fuelslot.in"
            elif portal_norm == "owner":
                role = "owner"
                pump_id = None
                display_name = name.strip() if name and name.strip() else f"Station Owner ({cleaned[-4:]})"
                email = f"owner_{cleaned[-4:]}@fuelslot.in"
            else:
                role = "customer"
                pump_id = None
                display_name = name.strip() if name and name.strip() else f"Motorist ({cleaned[-4:]})"
                email = f"motorist_{cleaned[-4:]}@fuelslot.in"

            user = user_repository.create({
                "id": user_id,
                "name": display_name,
                "email": email,
                "phone": full_phone,
                "passwordHash": hash_password("OtpLogin@123"),
                "role": role,
                "pumpId": pump_id,
                "avatarUrl": None,
            })
            log.info(f"New user registered via OTP for portal '{portal_norm}'", {"userId": user["id"], "role": role})
        else:
            # Existing user: update last login and update role/pumpId if logging into designated portal
            updates: dict[str, Any] = {}
            if portal_norm == "attendant":
                pump_id = assigned_staff_record.get("pumpId") if assigned_staff_record else user.get("pumpId")
                if user.get("role") != "attendant":
                    updates["role"] = "attendant"
                    user["role"] = "attendant"
                if pump_id and user.get("pumpId") != pump_id:
                    updates["pumpId"] = pump_id
                    user["pumpId"] = pump_id
            elif portal_norm == "owner":
                if user.get("role") not in ("owner", "admin", "platform_operator"):
                    updates["role"] = "owner"
                    user["role"] = "owner"
                # If owner has stations in database, link pumpId
                owner_pumps = pump_repository.find_by_owner_id(user["id"])
                if owner_pumps and not user.get("pumpId"):
                    updates["pumpId"] = owner_pumps[0]["id"]
                    user["pumpId"] = owner_pumps[0]["id"]

            if name and name.strip() and user.get("name") != name.strip():
                updates["name"] = name.strip()
                user["name"] = name.strip()

            if updates:
                user_repository.update(user["id"], updates)

            user_repository.update_last_login(user["id"])
            log.info(f"User logged in via OTP into portal '{portal_norm}'", {"userId": user["id"], "role": user.get("role")})

        token_payload = {
            "userId": user["id"],
            "id": user["id"],
            "email": user.get("email") or "",
            "role": user.get("role", "customer"),
            "name": user["name"],
            "pumpId": user.get("pumpId"),
        }
        access_token = generate_access_token(token_payload)
        refresh_token = generate_refresh_token(user["id"])

        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user.get("email"),
                "phone": user["phone"],
                "role": user.get("role", "customer"),
                "pumpId": user.get("pumpId"),
                "avatarUrl": user.get("avatarUrl")
            },
            "isNewUser": is_new,
            "portal": portal_norm
        }


otp_service = OtpService()
