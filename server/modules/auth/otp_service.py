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
from server.utils.errors import ValidationError, UnauthorizedError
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
    def verify_otp(phone: str, otp: str, name: Optional[str] = None) -> dict[str, Any]:
        cleaned = clean_phone(phone)
        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"
        entered_otp = otp.strip()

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

        # Look up existing user
        user = user_repository.find_by_phone(full_phone)
        is_new = False

        if not user:
            # Also check if cleaned matches
            for u in user_repository.find_all():
                if clean_phone(u.get("phone", "")) == cleaned:
                    user = u
                    break

        if not user:
            # Auto-create new user
            is_new = True
            user_id = generate_id("user")
            display_name = name.strip() if name and name.strip() else f"Motorist ({cleaned[-4:]})"
            email = f"motorist_{cleaned[-4:]}@fuelslot.in"

            user = user_repository.create({
                "id": user_id,
                "name": display_name,
                "email": email,
                "phone": full_phone,
                "passwordHash": hash_password("OtpLogin@123"),
                "role": "customer",
                "pumpId": None,
                "avatarUrl": None,
            })
            log.info("New user registered via OTP", {"userId": user["id"], "phone": full_phone})
        else:
            if name and name.strip() and user.get("name") != name.strip():
                user_repository.update(user["id"], {"name": name.strip()})
                user["name"] = name.strip()
            user_repository.update_last_login(user["id"])
            log.info("User logged in via OTP", {"userId": user["id"], "phone": full_phone})

        token_payload = {
            "userId": user["id"],
            "email": user.get("email") or "",
            "role": user.get("role", "customer"),
            "name": user["name"]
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
                "avatarUrl": user.get("avatarUrl")
            },
            "isNewUser": is_new
        }


otp_service = OtpService()
