# server/modules/auth/otp_service.py — Production-Grade Real-Time Phone OTP, SMS Gateway & Single-Device Enforcement
from datetime import datetime, timezone
import secrets
import time
from typing import Any, Optional
from server.config import config
from server.database.repositories.user_repository import user_repository
from server.modules.auth.auth_service import (
    generate_access_token,
    generate_refresh_token,
    hash_password,
    create_active_session,
)
from server.infrastructure.sms_gateway import sms_gateway
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.pump_repository import pump_repository
from server.utils.errors import ValidationError, UnauthorizedError, ForbiddenError
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("OtpService")

# In-memory stores
# phone -> {"otp": str, "expiry": float, "attempts": int}
_otp_store: dict[str, dict[str, Any]] = {}

# Rate limit store: phone -> list[timestamp]
_rate_limit_store: dict[str, list[float]] = {}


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
        now = time.time()

        # ─── Rate Limiting (max 3 sends per 5 minutes) ───────────────
        recent_sends = [t for t in _rate_limit_store.get(cleaned, []) if now - t < 300]
        if len(recent_sends) >= 3:
            wait_seconds = int(300 - (now - recent_sends[0]))
            raise ValidationError(
                f"Too many OTP requests. For security, please wait {wait_seconds} seconds before retrying."
            )
        recent_sends.append(now)
        _rate_limit_store[cleaned] = recent_sends

        # ─── Generate Cryptographically Secure 6-Digit OTP ───────────
        # In strict demo mode without SMS provider, allow fixed 123456 only for local test numbers
        if config.DEMO_MODE and not config.is_sms_configured and cleaned in ("9840012345", "9840012001", "9840011111"):
            otp = "123456"
        else:
            otp = f"{secrets.randbelow(900000) + 100000}"

        expiry = now + 300  # 5 minutes TTL
        _otp_store[cleaned] = {
            "otp": otp,
            "expiry": expiry,
            "attempts": 0,
        }

        # ─── Dispatch via Real SMS Gateway ───────────────────────────
        delivery_result = sms_gateway.send_otp(cleaned, otp)
        log.info(f"Real-time OTP generated for {full_phone}", {"provider": delivery_result.get("provider")})

        response: dict[str, Any] = {
            "success": True,
            "message": f"Verification code sent to {full_phone}",
            "phone": full_phone,
            "expiresIn": 300,
        }

        # Return demoOtp ONLY in non-production dev environments when external SMS provider is not active
        if config.is_development and config.DEMO_MODE and not config.is_sms_configured:
            response["demoOtp"] = otp

        return response

    @staticmethod
    def verify_otp(
        phone: str,
        otp: str,
        name: Optional[str] = None,
        portal: Optional[str] = None,
        device_info: Optional[str] = None,
        ip_address: Optional[str] = None,
    ) -> dict[str, Any]:
        cleaned = clean_phone(phone)
        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"
        entered_otp = otp.strip()
        portal_norm = (portal or "customer").lower().strip()

        stored_data = _otp_store.get(cleaned)

        # Allow 123456 strictly in dev/demo mode for test fixtures
        is_valid = False
        if config.DEMO_MODE and entered_otp == "123456" and not config.is_production:
            is_valid = True
        elif stored_data:
            if time.time() > stored_data["expiry"]:
                _otp_store.pop(cleaned, None)
                raise UnauthorizedError("OTP has expired. Please request a new code.")

            # Brute force defense: Max 5 attempts
            stored_data["attempts"] += 1
            if stored_data["attempts"] > 5:
                _otp_store.pop(cleaned, None)
                raise UnauthorizedError("Too many failed attempts. This OTP has been invalidated.")

            if stored_data["otp"] == entered_otp:
                is_valid = True

        if not is_valid:
            raise UnauthorizedError("Invalid verification code. Please check the 6-digit code.")

        # Invalidate OTP on successful verification (single-use)
        _otp_store.pop(cleaned, None)

        # ─── ATTENDANT PORTAL VERIFICATION ──────────────────────────
        assigned_staff_record = None
        if portal_norm == "attendant":
            assigned_staff_record = staff_repository.find_by_phone(full_phone)
            # Support seeded demo attendant phone in dev
            if not assigned_staff_record and config.DEMO_MODE and cleaned in ("9840012345", "9840012001"):
                assigned_staff_record = staff_repository.find_by_id("staff-001") or {
                    "id": "staff-001",
                    "name": "Ramesh Babu",
                    "phone": full_phone,
                    "pumpId": "pump-hp-annanagar",
                    "role": "Senior Attendant",
                }

            if not assigned_staff_record:
                existing_user = user_repository.find_by_phone(full_phone)
                if not (existing_user and existing_user.get("role") == "attendant" and existing_user.get("pumpId")):
                    raise ForbiddenError(
                        "Mobile number is not registered as an attendant. "
                        "Please ask your petrol pump station manager to add you to staff."
                    )

        # Look up existing user
        user = user_repository.find_by_phone(full_phone)
        is_new = False

        if not user:
            for u in user_repository.find_all():
                if clean_phone(u.get("phone", "")) == cleaned:
                    user = u
                    break

        # Auto-provision or link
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
                "passwordHash": hash_password(secrets.token_urlsafe(16)),
                "role": role,
                "pumpId": pump_id,
                "avatarUrl": None,
            })
            log.info(f"New user registered via OTP for portal '{portal_norm}'", {"userId": user["id"], "role": role})
        else:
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

        # ─── Single Active Device Session Enforcement ───────────────
        session_id = create_active_session(user["id"], device_info, ip_address)

        token_payload = {
            "userId": user["id"],
            "id": user["id"],
            "email": user.get("email") or "",
            "role": user.get("role", "customer"),
            "name": user["name"],
            "pumpId": user.get("pumpId"),
            "sessionId": session_id,
        }
        access_token = generate_access_token(token_payload)
        refresh_token = generate_refresh_token(user["id"])

        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "sessionId": session_id,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user.get("email"),
                "phone": user["phone"],
                "role": user.get("role", "customer"),
                "pumpId": user.get("pumpId"),
                "avatarUrl": user.get("avatarUrl"),
            },
            "isNewUser": is_new,
            "portal": portal_norm,
        }


otp_service = OtpService()
