# server/modules/auth/auth_service.py — JWT, bcrypt/scrypt hashing, brute-force protection, reset & session lifecycle
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import re
import secrets
import time
from typing import Any, Optional
import jwt

try:
    import bcrypt  # type: ignore
except ImportError:  # pragma: no cover
    bcrypt = None

from server.config import config
from server.database.connection import get_db
from server.database.repositories.user_repository import user_repository, refresh_token_repository
from server.database.repositories.staff_repository import staff_repository
from server.infrastructure.redis_client import redis_client
from server.utils.errors import UnauthorizedError, ValidationError, ConflictError, ForbiddenError, RateLimitError
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("AuthService")

PUBLIC_REGISTER_ROLES = {"customer", "owner", "attendant"}
_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")


def _sha256_hex(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def create_active_session(user_id: str, device_info: Optional[str] = None, ip_address: Optional[str] = None) -> str:
    """Enforce single active device policy by superseding any previous session."""
    session_id = secrets.token_hex(24)
    now = datetime.now(timezone.utc).isoformat()
    try:
        db = get_db()
        db.execute(
            """
            UPDATE user_sessions
            SET is_active = 0, revoked_at = ?
            WHERE user_id = ? AND is_active = 1
            """,
            (now, user_id),
        )
        db.execute(
            """
            INSERT INTO user_sessions (session_id, user_id, device_info, ip_address, is_active, created_at)
            VALUES (?, ?, ?, ?, 1, ?)
            """,
            (session_id, user_id, device_info or "Web Browser", ip_address or "127.0.0.1", now),
        )
        db.execute(
            """
            UPDATE users
            SET current_session_id = ?, last_login_at = ?, login_device = ?
            WHERE id = ?
            """,
            (session_id, now, device_info or "Web Browser", user_id),
        )
        db.commit()
    except Exception as e:
        log.warn(f"Note during create_active_session: {e}")
    return session_id


def hash_password(password: str) -> str:
    if bcrypt is not None:
        hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12))
        return hashed.decode("utf-8")
    salt = os.urandom(16).hex()
    key = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
    return f"{salt}:{key}"


def verify_password(password: str, stored: str) -> bool:
    if not stored or not password:
        return False
    if stored.startswith(("$2a$", "$2b$", "$2y$")):
        if bcrypt is None:
            return False
        try:
            return bcrypt.checkpw(password.encode("utf-8"), stored.encode("utf-8"))
        except Exception:
            return False
    if ":" not in stored:
        return False
    parts = stored.split(":")
    if len(parts) != 2:
        return False
    salt, expected_hash = parts
    try:
        derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
        return hmac.compare_digest(derived, expected_hash)
    except Exception:
        return False


def generate_access_token(payload: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(seconds=config.JWT_ACCESS_EXPIRY_SECONDS)
    token_data = {**payload, "exp": exp, "iat": now}
    return jwt.encode(token_data, config.JWT_SECRET, algorithm=config.JWT_ALGORITHM)


def generate_refresh_token(user_id: str) -> str:
    token = secrets.token_hex(40)
    exp = (datetime.now(timezone.utc) + timedelta(seconds=config.JWT_REFRESH_EXPIRY_SECONDS)).isoformat()
    refresh_token_repository.create(generate_id("rt"), user_id, token, exp)
    return token


class AuthService:
    @staticmethod
    def _format_user(user: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": user["id"],
            "name": user["name"],
            "email": user.get("email") or "",
            "username": user.get("username") or "",
            "phone": user.get("phone") or "",
            "role": user["role"],
            "pumpId": user.get("pumpId"),
            "avatarUrl": user.get("avatarUrl"),
        }

    @staticmethod
    def register(data: dict[str, Any]) -> dict[str, Any]:
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        username = (data.get("username") or "").strip().lower()
        phone = (data.get("phone") or "").strip()
        password = data.get("password") or ""
        role = (data.get("role") or "customer").lower().strip()
        invite_code = (data.get("inviteCode") or "").strip()

        if role in ("admin", "platform_operator", "operator", "super_admin"):
            raise ForbiddenError("Public registration for platform administration is not permitted.")
        if role not in PUBLIC_REGISTER_ROLES:
            raise ForbiddenError("Invalid role. Allowed public roles: customer, owner, attendant.")

        if not name or not password:
            raise ValidationError("Name and password are required")
        if not email and not username:
            raise ValidationError("Email address or username is required")
        if username and not _USERNAME_RE.match(username):
            raise ValidationError("Username must be 3-32 characters (letters, numbers, '.', '_', '-')")
        if len(password) < 8:
            raise ValidationError("Password must be at least 8 characters")

        pump_id: Optional[str] = None
        matched_staff: Optional[dict[str, Any]] = None
        if role == "attendant":
            if invite_code:
                matched_staff = staff_repository.find_by_invite_code_hash(_sha256_hex(invite_code))
            if not matched_staff:
                matched_staff = staff_repository.find_invitation(email=email or None, phone=phone or None)
            if not matched_staff or str(matched_staff.get("status", "")).upper() != "ACTIVE":
                raise ForbiddenError("Attendants must be invited by an authorized pump station owner before registering.")
            pump_id = matched_staff["pumpId"]

        if email and user_repository.find_by_email(email):
            raise ConflictError("An account with this email already exists")

        effective_username = username or (email.split("@")[0].lower() if email else "")
        if effective_username and not username:
            # Auto-derive a unique handle only when user omitted explicit username
            base_u = re.sub(r"[^a-z0-9._-]", "", effective_username)[:24] or "user"
            candidate = base_u if len(base_u) >= 3 else f"{base_u}_usr"
            if user_repository.find_by_username(candidate):
                candidate = f"{candidate[:24]}_{secrets.token_hex(2)}"
            effective_username = candidate
        elif effective_username and user_repository.find_by_username(effective_username):
            raise ConflictError("This username is already taken")

        if phone and user_repository.find_by_phone(phone):
            raise ConflictError("An account with this phone number already exists")

        user_id = generate_id("user")
        pwd_hash = hash_password(password)

        user = user_repository.create({
            "id": user_id,
            "name": name,
            "email": email or None,
            "username": effective_username or None,
            "phone": phone,
            "passwordHash": pwd_hash,
            "role": role,
            "pumpId": pump_id,
            "avatarUrl": data.get("avatarUrl"),
        })

        if matched_staff:
            staff_repository.update_invite_link(matched_staff["id"], user["id"], clear_invite_code=True)

        session_id = create_active_session(user["id"], data.get("deviceInfo"), data.get("ipAddress"))
        token_payload = {
            "userId": user["id"],
            "id": user["id"],
            "email": user.get("email") or "",
            "username": user.get("username") or "",
            "role": user["role"],
            "name": user["name"],
            "pumpId": user.get("pumpId"),
            "sessionId": session_id,
        }
        access_token = generate_access_token(token_payload)
        refresh_token = generate_refresh_token(user["id"])

        log.info("User registered", {"userId": user["id"], "role": user["role"]})
        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "sessionId": session_id,
            "user": AuthService._format_user(user),
        }

    @staticmethod
    def activate_attendant_invite(data: dict[str, Any]) -> dict[str, Any]:
        invite_code = (data.get("inviteCode") or "").strip()
        email = (data.get("email") or "").strip().lower()
        username = (data.get("username") or "").strip().lower()
        password = data.get("password") or ""
        name = (data.get("name") or "").strip()
        phone = (data.get("phone") or "").strip()

        if not invite_code:
            raise ValidationError("Owner invitation code is required")
        staff = staff_repository.find_by_invite_code_hash(_sha256_hex(invite_code))
        if not staff or str(staff.get("status", "")).upper() != "ACTIVE":
            raise ForbiddenError("Invalid or already claimed attendant invitation code.")
        if not password or len(password) < 8:
            raise ValidationError("Password must be at least 8 characters")
        if not email and not username and not staff.get("email"):
            raise ValidationError("Email address or username is required to activate your attendant account")

        final_email = email or (staff.get("email") or "").strip().lower() or None
        final_phone = phone or staff.get("phone") or ""
        final_name = name or staff.get("name") or "Forecourt Attendant"

        if staff.get("userId"):
            raise ConflictError("This attendant invitation has already been activated.")
        if final_email and user_repository.find_by_email(final_email):
            raise ConflictError("An account with this email already exists")
        if username:
            if not _USERNAME_RE.match(username):
                raise ValidationError("Username must be 3-32 characters (letters, numbers, '.', '_', '-')")
            if user_repository.find_by_username(username):
                raise ConflictError("This username is already taken")

        return AuthService.register({
            "name": final_name,
            "email": final_email,
            "username": username,
            "phone": final_phone,
            "password": password,
            "role": "attendant",
            "inviteCode": invite_code,
            "deviceInfo": data.get("deviceInfo"),
            "ipAddress": data.get("ipAddress"),
        })

    @staticmethod
    def login(data: dict[str, Any]) -> dict[str, Any]:
        identifier = (
            data.get("identifier")
            or data.get("email")
            or data.get("username")
            or ""
        ).strip()
        password = data.get("password") or ""
        portal = (data.get("portal") or "").strip().lower()

        if not identifier or not password:
            raise ValidationError("Email or username and password are required")

        if portal and portal != "super_admin" and portal not in PUBLIC_REGISTER_ROLES:
            raise ForbiddenError("Invalid login portal. Allowed portals: customer, owner, attendant.")

        # Login brute-force protection
        fail_key = f"login_fail:{identifier.lower()}"
        if config.LOGIN_BRUTE_FORCE_ENABLED:
            fail_state = redis_client.get_json(fail_key)
            if fail_state and fail_state.get("lockedUntil", 0) > time.time():
                retry_sec = max(1, int(fail_state["lockedUntil"] - time.time()))
                raise RateLimitError(retry_sec)

        user = user_repository.find_by_identifier(identifier)
        if not user or not verify_password(password, user["passwordHash"]):
            if config.LOGIN_BRUTE_FORCE_ENABLED:
                fail_state = redis_client.get_json(fail_key) or {"count": 0, "lockedUntil": 0}
                fail_state["count"] = int(fail_state.get("count", 0)) + 1
                if fail_state["count"] >= config.LOGIN_MAX_ATTEMPTS:
                    fail_state["lockedUntil"] = time.time() + config.LOGIN_LOCKOUT_SECONDS
                redis_client.set_json(fail_key, fail_state, ex=config.LOGIN_LOCKOUT_SECONDS)
            raise UnauthorizedError("Invalid email/username or password")

        if not user.get("isActive", 1):
            raise UnauthorizedError("Account is deactivated")

        user_role = str(user.get("role") or "customer").lower().strip()
        if portal:
            if portal == "super_admin":
                if user_role not in ("super_admin", "platform_operator", "admin"):
                    raise ForbiddenError("Super Admin console access requires an authorized platform administrator account.")
            else:
                if user_role in ("admin", "platform_operator", "operator", "super_admin"):
                    raise ForbiddenError("Administrative accounts cannot sign in via public portals.")
                if portal == "customer" and user_role != "customer":
                    raise ForbiddenError(f"This account belongs to the '{user_role}' portal, not Customer Login.")
                if portal == "owner" and user_role != "owner":
                    raise ForbiddenError(
                        "Only Pump Owner accounts can sign in here. Customers must create an owner account and apply for pump approval."
                    )
                if portal == "attendant":
                    if user_role != "attendant":
                        raise ForbiddenError(f"This account belongs to the '{user_role}' portal, not Attendant Terminal.")
                    if not user.get("pumpId"):
                        raise ForbiddenError("Attendant account is not linked to an approved station invitation.")

        redis_client.delete(fail_key)
        user_repository.update_last_login(user["id"])

        session_id = create_active_session(user["id"], data.get("deviceInfo"), data.get("ipAddress"))
        token_payload = {
            "userId": user["id"],
            "id": user["id"],
            "email": user.get("email") or "",
            "username": user.get("username") or "",
            "role": user["role"],
            "name": user["name"],
            "pumpId": user.get("pumpId"),
            "sessionId": session_id,
        }
        access_token = generate_access_token(token_payload)

        # Rotate refresh token
        refresh_token_repository.delete_by_user_id(user["id"])
        refresh_token = generate_refresh_token(user["id"])

        log.info("User logged in", {"userId": user["id"], "role": user["role"]})
        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "sessionId": session_id,
            "user": AuthService._format_user(user),
        }

    @staticmethod
    def request_password_reset(identifier: str) -> dict[str, Any]:
        ident = (identifier or "").strip()
        if not ident:
            raise ValidationError("Email address or username is required")

        limited, retry_after = redis_client.rate_limit(f"pwreset_rl:{ident.lower()}", 3, 900)
        if limited:
            raise RateLimitError(max(1, int(retry_after)))

        generic_response: dict[str, Any] = {
            "success": True,
            "message": "If an account exists for that email or username, a password reset token has been generated.",
        }

        user = user_repository.find_by_identifier(ident)
        if not user or not user.get("isActive", 1):
            return generic_response

        raw_token = secrets.token_urlsafe(24)
        token_hash = _sha256_hex(raw_token)
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
        now = datetime.now(timezone.utc).isoformat()

        db = get_db()
        db.execute("DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL", (user["id"],))
        db.execute(
            """
            INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (generate_id("pwr"), user["id"], token_hash, expires_at, now),
        )
        db.commit()

        log.info("Password reset requested", {"userId": user["id"]})
        if not config.is_production:
            generic_response["resetToken"] = raw_token
            generic_response["expiresInMinutes"] = 15
        return generic_response

    @staticmethod
    def reset_password(token: str, new_password: str) -> dict[str, Any]:
        raw_token = (token or "").strip()
        if not raw_token:
            raise ValidationError("Reset token is required")
        if not new_password or len(new_password) < 8:
            raise ValidationError("New password must be at least 8 characters")

        db = get_db()
        row = db.execute(
            "SELECT * FROM password_reset_tokens WHERE token_hash = ?",
            (_sha256_hex(raw_token),),
        ).fetchone()
        if not row:
            raise UnauthorizedError("Invalid or expired password reset token")

        record = dict(row)
        if record.get("used_at"):
            raise UnauthorizedError("This password reset token has already been used")

        try:
            exp_dt = datetime.fromisoformat(str(record["expires_at"]).replace("Z", "+00:00"))
            if exp_dt < datetime.now(timezone.utc):
                raise UnauthorizedError("Password reset token has expired")
        except (ValueError, TypeError):
            raise UnauthorizedError("Invalid password reset token expiry")

        now = datetime.now(timezone.utc).isoformat()
        new_hash = hash_password(new_password)
        user_id = record["user_id"]

        user_repository.update(user_id, {"passwordHash": new_hash})
        db.execute("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?", (now, record["id"]))
        db.execute("UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE user_id = ?", (now, user_id))
        db.execute("UPDATE users SET current_session_id = NULL WHERE id = ?", (user_id,))
        db.commit()
        refresh_token_repository.delete_by_user_id(user_id)

        log.info("Password reset completed", {"userId": user_id})
        return {"success": True, "message": "Password updated successfully. Please sign in with your new password."}

    @staticmethod
    def change_password(user_id: str, current_password: str, new_password: str) -> dict[str, Any]:
        if not current_password or not new_password:
            raise ValidationError("Current password and new password are required")
        if len(new_password) < 8:
            raise ValidationError("New password must be at least 8 characters")

        user = user_repository.find_by_id(user_id)
        if not user or not verify_password(current_password, user["passwordHash"]):
            raise UnauthorizedError("Current password is incorrect")

        user_repository.update(user_id, {"passwordHash": hash_password(new_password)})
        refresh_token_repository.delete_by_user_id(user_id)
        log.info("User changed password", {"userId": user_id})
        return {"success": True, "message": "Password changed successfully."}

    @staticmethod
    def refresh(token: str, device_info: Optional[str] = None, ip_address: Optional[str] = None) -> dict[str, str]:
        if not token:
            raise UnauthorizedError("Refresh token is required")

        stored = refresh_token_repository.find_by_token(token)
        if not stored:
            raise UnauthorizedError("Invalid refresh token")

        expires_at = stored.get("expiresAt", "")
        try:
            exp_dt = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
            if exp_dt < datetime.now(timezone.utc):
                refresh_token_repository.delete_by_token(token)
                raise UnauthorizedError("Refresh token expired")
        except (ValueError, TypeError):
            pass

        user = user_repository.find_by_id(stored["userId"])
        if not user:
            raise UnauthorizedError("User not found")
        if not user.get("isActive", 1):
            raise UnauthorizedError("Account is deactivated")

        # Rotate: delete old, issue new
        refresh_token_repository.delete_by_token(token)
        session_id = user.get("current_session_id") or create_active_session(user["id"], device_info, ip_address)
        token_payload = {
            "userId": user["id"],
            "id": user["id"],
            "email": user["email"],
            "role": user["role"],
            "name": user["name"],
            "pumpId": user.get("pumpId"),
            "sessionId": session_id,
        }
        access_token = generate_access_token(token_payload)
        new_refresh = generate_refresh_token(user["id"])

        return {
            "accessToken": access_token,
            "refreshToken": new_refresh,
        }

    @staticmethod
    def logout(user: dict[str, Any]) -> dict[str, Any]:
        user_id = user.get("id") or user.get("userId")
        session_id = user.get("sessionId")
        now = datetime.now(timezone.utc).isoformat()
        try:
            db = get_db()
            if session_id:
                db.execute(
                    "UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE session_id = ?",
                    (now, session_id),
                )
            if user_id:
                db.execute("UPDATE users SET current_session_id = NULL WHERE id = ?", (user_id,))
                refresh_token_repository.delete_by_user_id(user_id)
            db.commit()
        except Exception as exc:
            log.warn(f"Logout cleanup note: {exc}")
        return {"success": True, "message": "Logged out successfully"}

    @staticmethod
    def verify_access_token(token: str) -> dict[str, Any]:
        try:
            payload = jwt.decode(token, config.JWT_SECRET, algorithms=[config.JWT_ALGORITHM])
            return payload
        except jwt.PyJWTError:
            raise UnauthorizedError("Invalid or expired access token")

    @staticmethod
    def get_profile(user_id: str) -> dict[str, Any]:
        user = user_repository.find_by_id(user_id)
        if not user:
            raise UnauthorizedError("User not found")
        return {
            "id": user["id"],
            "name": user["name"],
            "email": user.get("email") or "",
            "username": user.get("username") or "",
            "phone": user.get("phone") or "",
            "role": user["role"],
            "pumpId": user.get("pumpId"),
            "avatarUrl": user.get("avatarUrl"),
            "createdAt": user.get("createdAt"),
        }

    @staticmethod
    def update_profile(user_id: str, updates: dict[str, Any]) -> dict[str, Any]:
        user = user_repository.find_by_id(user_id)
        if not user:
            raise UnauthorizedError("User not found")

        safe_updates: dict[str, Any] = {}
        if updates.get("name") and str(updates["name"]).strip():
            safe_updates["name"] = str(updates["name"]).strip()
        if updates.get("email") and str(updates["email"]).strip():
            new_email = str(updates["email"]).strip().lower()
            existing = user_repository.find_by_email(new_email)
            if existing and existing["id"] != user_id:
                raise ConflictError("Email is already associated with another account")
            safe_updates["email"] = new_email

        if safe_updates:
            user_repository.update(user_id, safe_updates)
        return AuthService.get_profile(user_id)


auth_service = AuthService()
