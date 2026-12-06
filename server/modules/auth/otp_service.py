# server/modules/auth/otp_service.py — Production-Grade Real-Time Phone OTP, Redis/DB Hashed Storage & Strict RBAC
from datetime import datetime, timezone
import hashlib
import hmac
import secrets
import time
from typing import Any, Optional

from server.config import config
from server.database.connection import get_db
from server.database.repositories.user_repository import user_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.pump_repository import pump_repository
from server.infrastructure.redis_client import redis_client
from server.infrastructure.sms_gateway import sms_gateway
from server.modules.auth.auth_service import (
    generate_access_token,
    generate_refresh_token,
    hash_password,
    create_active_session,
)
from server.utils.errors import AppError, ValidationError, UnauthorizedError, ForbiddenError, RateLimitError
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("OtpService")

PUBLIC_PORTALS = {"customer", "owner", "attendant"}


def clean_phone(phone: str) -> str:
    cleaned = "".join(ch for ch in (phone or "") if ch.isdigit())
    if len(cleaned) == 12 and cleaned.startswith("91"):
        cleaned = cleaned[2:]
    elif len(cleaned) == 11 and cleaned.startswith("0"):
        cleaned = cleaned[1:]
    return cleaned


def _hash_otp(cleaned_phone: str, otp: str) -> str:
    msg = f"{cleaned_phone}:{otp}".encode("utf-8")
    return hmac.new(config.JWT_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def _redis_otp_key(cleaned_phone: str) -> str:
    return f"otp:challenge:{cleaned_phone}"


def _store_otp_challenge(cleaned_phone: str, otp_hash: str, expires_at: float, resend_after: float) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "phone": cleaned_phone,
        "otp_hash": otp_hash,
        "expires_at": expires_at,
        "attempts": 0,
        "resend_after": resend_after,
        "created_at": now_iso,
    }
    ttl = max(1, int(expires_at - time.time()))
    redis_client.set_json(_redis_otp_key(cleaned_phone), record, ex=ttl)

    # Also persist to DB so multi-worker deployments stay synchronized even if Redis is offline
    try:
        db = get_db()
        db.execute("DELETE FROM otp_challenges WHERE phone = ?", (cleaned_phone,))
        db.execute(
            """
            INSERT INTO otp_challenges (phone, otp_hash, expires_at, attempts, resend_after, created_at)
            VALUES (?, ?, ?, 0, ?, ?)
            """,
            (cleaned_phone, otp_hash, expires_at, resend_after, now_iso),
        )
        db.commit()
    except Exception as exc:
        log.warn(f"DB OTP persistence fallback note: {type(exc).__name__}")


def _load_otp_challenge(cleaned_phone: str) -> Optional[dict[str, Any]]:
    cached = redis_client.get_json(_redis_otp_key(cleaned_phone))
    if cached:
        return cached
    try:
        row = get_db().execute("SELECT * FROM otp_challenges WHERE phone = ?", (cleaned_phone,)).fetchone()
        return dict(row) if row else None
    except Exception:
        return None


def _increment_otp_attempts(cleaned_phone: str, current: dict[str, Any]) -> int:
    new_attempts = int(current.get("attempts", 0)) + 1
    current["attempts"] = new_attempts
    ttl = max(1, int(float(current["expires_at"]) - time.time()))
    redis_client.set_json(_redis_otp_key(cleaned_phone), current, ex=ttl)
    try:
        db = get_db()
        db.execute("UPDATE otp_challenges SET attempts = ? WHERE phone = ?", (new_attempts, cleaned_phone))
        db.commit()
    except Exception:
        pass
    return new_attempts


def _consume_otp_challenge(cleaned_phone: str) -> None:
    redis_client.delete(_redis_otp_key(cleaned_phone))
    try:
        db = get_db()
        db.execute("DELETE FROM otp_challenges WHERE phone = ?", (cleaned_phone,))
        db.commit()
    except Exception:
        pass


class OtpService:
    @staticmethod
    def send_otp(phone: str) -> dict[str, Any]:
        if not config.OTP_ENABLED:
            raise ForbiddenError(
                "OTP authentication is disabled (AUTH_PROVIDER=password, OTP_ENABLED=false). "
                "Sign in with your email/username and password."
            )
        cleaned = clean_phone(phone)
        if len(cleaned) != 10 or not cleaned.isdigit():
            raise ValidationError("Please enter a valid 10-digit mobile number")

        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"
        masked_phone = f"+91 {cleaned[:3]}****{cleaned[-3:]}"
        now = time.time()

        # 1. Resend cooldown check
        existing = _load_otp_challenge(cleaned)
        if existing and float(existing.get("resend_after", 0)) > now:
            wait_sec = max(1, int(float(existing["resend_after"]) - now))
            raise RateLimitError(wait_sec)

        # 2. Distributed rate limiting (Redis sorted set / fallback)
        if not config.is_testing:
            limited, retry_after = redis_client.rate_limit(
                f"otp_send:{cleaned}",
                config.OTP_RATE_LIMIT_MAX,
                config.OTP_RATE_LIMIT_WINDOW_SECONDS,
            )
            if limited:
                raise RateLimitError(max(1, int(retry_after)))

        # 3. Generate cryptographically secure 6-digit OTP and store HMAC hash
        otp = f"{secrets.randbelow(900000) + 100000}"
        otp_hash = _hash_otp(cleaned, otp)
        expires_at = now + config.OTP_EXPIRY_SECONDS
        resend_after = now + config.OTP_RESEND_COOLDOWN_SECONDS

        # 4. Dispatch via real SMS gateway before claiming delivery
        delivery_result = sms_gateway.send_otp(cleaned, otp)

        if not delivery_result.get("configured", False):
            # In production: never pretend an OTP was delivered
            if config.is_production:
                raise AppError(
                    "SMS gateway is NOT CONFIGURED. Configure Fast2SMS, MSG91, or Twilio credentials.",
                    status_code=503,
                    code="SMS_NOT_CONFIGURED",
                )
            # In local dev/test mode: store challenge only if demo_mode_allowed so tests can exercise OTP flow
            if not config.demo_mode_allowed and not config.is_testing:
                raise AppError(
                    "SMS gateway is NOT CONFIGURED.",
                    status_code=503,
                    code="SMS_NOT_CONFIGURED",
                )

        if delivery_result.get("configured") and not delivery_result.get("delivered"):
            raise AppError(
                "Unable to deliver SMS verification code. Please try again shortly.",
                status_code=502,
                code="SMS_DELIVERY_FAILED",
            )

        _store_otp_challenge(cleaned, otp_hash, expires_at, resend_after)
        log.info(
            f"OTP challenge created for {masked_phone}",
            {"provider": delivery_result.get("provider"), "status": delivery_result.get("status")},
        )

        response: dict[str, Any] = {
            "success": bool(delivery_result.get("delivered")),
            "delivered": bool(delivery_result.get("delivered")),
            "smsConfigured": bool(delivery_result.get("configured")),
            "deliveryStatus": delivery_result.get("status", "UNKNOWN"),
            "provider": delivery_result.get("provider", "none"),
            "message": (
                f"Verification code sent to {full_phone}"
                if delivery_result.get("delivered")
                else "SMS gateway NOT CONFIGURED (local development/test mode)"
            ),
            "phone": full_phone,
            "expiresIn": config.OTP_EXPIRY_SECONDS,
            "resendCooldown": config.OTP_RESEND_COOLDOWN_SECONDS,
        }

        # Never expose demoOtp in production or when real SMS is active
        if not config.is_production and (config.demo_mode_allowed or config.is_testing) and not delivery_result.get("delivered"):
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
        is_registration: bool = False,
    ) -> dict[str, Any]:
        if not config.OTP_ENABLED:
            raise ForbiddenError(
                "OTP authentication is disabled (AUTH_PROVIDER=password, OTP_ENABLED=false). "
                "Sign in with your email/username and password."
            )
        cleaned = clean_phone(phone)
        if len(cleaned) != 10 or not cleaned.isdigit():
            raise ValidationError("Please enter a valid 10-digit mobile number")

        full_phone = f"+91 {cleaned[:5]} {cleaned[5:]}"
        entered_otp = (otp or "").strip()
        portal_norm = (portal or "customer").lower().strip()

        if portal_norm not in PUBLIC_PORTALS:
            raise ForbiddenError("Invalid login portal. Allowed portals: customer, owner, attendant.")

        stored_data = _load_otp_challenge(cleaned)
        if not stored_data:
            raise UnauthorizedError("No active verification code found. Please request a new OTP.")

        if time.time() > float(stored_data["expires_at"]):
            _consume_otp_challenge(cleaned)
            raise UnauthorizedError("OTP has expired. Please request a new code.")

        attempts = _increment_otp_attempts(cleaned, stored_data)
        if attempts > config.OTP_MAX_ATTEMPTS:
            _consume_otp_challenge(cleaned)
            raise UnauthorizedError("Too many failed attempts. This OTP has been invalidated.")

        expected_hash = stored_data["otp_hash"]
        entered_hash = _hash_otp(cleaned, entered_otp)
        if not hmac.compare_digest(expected_hash, entered_hash):
            raise UnauthorizedError("Invalid verification code. Please check the 6-digit code.")

        # Single-use: consume OTP immediately before role checks
        _consume_otp_challenge(cleaned)

        # Look up existing user by normalized phone
        user = user_repository.find_by_phone(full_phone)
        if not user:
            for u in user_repository.find_all():
                if clean_phone(u.get("phone", "")) == cleaned:
                    user = u
                    break

        # ─── ATTENDANT PORTAL VERIFICATION ──────────────────────────
        assigned_staff_record = None
        if portal_norm == "attendant":
            assigned_staff_record = staff_repository.find_by_phone(full_phone)
            if not assigned_staff_record or str(assigned_staff_record.get("status", "")).upper() != "ACTIVE":
                raise ForbiddenError(
                    "Mobile number is not registered as an attendant. "
                    "Please ask your petrol pump station manager to invite you."
                )

            if user and (user.get("role") or "").lower() not in ("attendant",):
                raise ForbiddenError(
                    "This phone number belongs to a non-attendant account and cannot access the attendant terminal."
                )

        # ─── STRICT PORTAL ROLE BOUNDARY ENFORCEMENT ────────────────
        if user:
            existing_role = (user.get("role") or "customer").lower()

            if existing_role in ("admin", "platform_operator", "operator", "super_admin"):
                raise ForbiddenError("Platform operator accounts cannot log in through public portals.")

            if portal_norm == "owner" and existing_role != "owner":
                # CRITICAL SECURITY RULE: Never allow a customer (or attendant) to become an owner
                # by selecting the owner login portal.
                raise ForbiddenError(
                    "This mobile number is already registered with a non-owner account. "
                    "Customers cannot escalate to pump owner via the owner portal."
                )

            if portal_norm == "customer" and existing_role != "customer":
                raise ForbiddenError(
                    f"This account is registered as a {existing_role}. Please use your dedicated {existing_role} portal."
                )

            if not user.get("isActive", 1):
                raise UnauthorizedError("Account is deactivated")

            updates: dict[str, Any] = {}
            if portal_norm == "attendant" and assigned_staff_record:
                pump_id = assigned_staff_record.get("pumpId")
                if pump_id and user.get("pumpId") != pump_id:
                    updates["pumpId"] = pump_id
                    user["pumpId"] = pump_id
            elif portal_norm == "owner":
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
            is_new = False
            log.info(f"User logged in via OTP into portal '{portal_norm}'", {"userId": user["id"], "role": existing_role})
        else:
            # Auto-provision new account strictly for the verified public portal
            is_new = True
            user_id = generate_id("user")

            if portal_norm == "attendant":
                role = "attendant"
                pump_id = assigned_staff_record["pumpId"] if assigned_staff_record else None
                display_name = (assigned_staff_record.get("name") if assigned_staff_record else None) or (name.strip() if name else None) or f"Attendant ({cleaned[-4:]})"
                email = f"attendant_{cleaned}@fuelslot.local"
            elif portal_norm == "owner":
                role = "owner"
                pump_id = None
                display_name = name.strip() if name and name.strip() else f"Station Owner ({cleaned[-4:]})"
                email = f"owner_{cleaned}@fuelslot.local"
            else:
                role = "customer"
                pump_id = None
                display_name = name.strip() if name and name.strip() else f"Motorist ({cleaned[-4:]})"
                email = f"customer_{cleaned}@fuelslot.local"

            user = user_repository.create({
                "id": user_id,
                "name": display_name,
                "email": email,
                "phone": full_phone,
                "passwordHash": hash_password(secrets.token_urlsafe(24)),
                "role": role,
                "pumpId": pump_id,
                "avatarUrl": None,
            })

            # Link staff invitation to newly created attendant userId
            if role == "attendant" and assigned_staff_record:
                try:
                    db = get_db()
                    db.execute("UPDATE staff SET userId = ? WHERE id = ?", (user["id"], assigned_staff_record["id"]))
                    db.commit()
                except Exception:
                    pass

            log.info(f"New user registered via OTP for portal '{portal_norm}'", {"userId": user["id"], "role": role})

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
