# server/modules/auth/auth_service.py — JWT + password hashing with scrypt
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets
from typing import Any, Optional
import jwt
from server.config import config
from server.database.connection import get_db
from server.database.repositories.user_repository import user_repository, refresh_token_repository
from server.database.repositories.staff_repository import staff_repository
from server.utils.errors import UnauthorizedError, ValidationError, ConflictError, ForbiddenError
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("AuthService")


def create_active_session(user_id: str, device_info: Optional[str] = None, ip_address: Optional[str] = None) -> str:
    """Enforce single active device policy by superseding any previous session."""
    session_id = secrets.token_hex(24)
    now = datetime.now(timezone.utc).isoformat()
    try:
        db = get_db()
        # Invalidate previous active sessions
        db.execute("""
            UPDATE user_sessions
            SET is_active = 0, revoked_at = ?
            WHERE user_id = ? AND is_active = 1
        """, (now, user_id))
        # Record new session
        db.execute("""
            INSERT INTO user_sessions (session_id, user_id, device_info, ip_address, is_active, created_at)
            VALUES (?, ?, ?, ?, 1, ?)
        """, (session_id, user_id, device_info or "Web Browser", ip_address or "127.0.0.1", now))
        # Update user active session pointer
        db.execute("""
            UPDATE users
            SET current_session_id = ?, last_login_at = ?, login_device = ?
            WHERE id = ?
        """, (session_id, now, device_info or "Web Browser", user_id))
        db.commit()
    except Exception as e:
        log.warn(f"Note during create_active_session: {e}")
    return session_id


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    key = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
    return f"{salt}:{key}"


def verify_password(password: str, stored: str) -> bool:
    if not stored or ":" not in stored:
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
    def register(data: dict[str, Any]) -> dict[str, Any]:
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        phone = (data.get("phone") or "").strip()
        password = data.get("password") or ""
        role = (data.get("role") or "customer").lower().strip()

        if role in ("admin", "platform_operator", "operator"):
            raise ForbiddenError("Public registration for platform administration is not permitted.")

        pump_id = data.get("pumpId")
        if role == "attendant":
            staff = staff_repository.find_by_phone(phone)
            if not staff:
                raise ForbiddenError("Attendants must be invited by an authorized pump station owner before registering.")
            pump_id = staff["pumpId"]

        if not name or not email or not phone or not password:
            raise ValidationError("Name, email, phone, and password are required")
        if len(password) < 6:
            raise ValidationError("Password must be at least 6 characters")

        existing = user_repository.find_by_email(email)
        if existing:
            raise ConflictError("An account with this email already exists")

        user_id = generate_id("user")
        pwd_hash = hash_password(password)

        user = user_repository.create({
            "id": user_id,
            "name": name,
            "email": email,
            "phone": phone,
            "passwordHash": pwd_hash,
            "role": role,
            "pumpId": pump_id,
            "avatarUrl": data.get("avatarUrl")
        })

        session_id = create_active_session(user["id"], data.get("deviceInfo"), data.get("ipAddress"))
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
        refresh_token = generate_refresh_token(user["id"])

        log.info("User registered", {"userId": user["id"], "role": user["role"]})
        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "phone": user["phone"],
                "role": user["role"],
                "pumpId": user.get("pumpId"),
                "avatarUrl": user.get("avatarUrl")
            }
        }

    @staticmethod
    def login(data: dict[str, Any]) -> dict[str, Any]:
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""

        if not email or not password:
            raise ValidationError("Email and password are required")

        user = user_repository.find_by_email(email)
        if not user or not verify_password(password, user["passwordHash"]):
            raise UnauthorizedError("Invalid email or password")

        if not user.get("isActive", 1):
            raise UnauthorizedError("Account is deactivated")

        user_repository.update_last_login(user["id"])

        session_id = create_active_session(user["id"], data.get("deviceInfo"), data.get("ipAddress"))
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

        # Rotate refresh token
        refresh_token_repository.delete_by_user_id(user["id"])
        refresh_token = generate_refresh_token(user["id"])

        log.info("User logged in", {"userId": user["id"], "role": user["role"]})
        return {
            "accessToken": access_token,
            "refreshToken": refresh_token,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "phone": user["phone"],
                "role": user["role"],
                "pumpId": user.get("pumpId"),
                "avatarUrl": user.get("avatarUrl")
            }
        }

    @staticmethod
    def refresh(token: str, device_info: Optional[str] = None, ip_address: Optional[str] = None) -> dict[str, str]:
        if not token:
            raise UnauthorizedError("Refresh token is required")

        stored = refresh_token_repository.find_by_token(token)
        if not stored:
            raise UnauthorizedError("Invalid refresh token")

        expires_at = stored.get("expiresAt", "")
        # Parse ISO date
        try:
            exp_dt = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
            if exp_dt < datetime.now(timezone.utc):
                refresh_token_repository.delete_by_token(token)
                raise UnauthorizedError("Refresh token expired")
        except (ValueError, TypeError):
            pass

        user = user_repository.find_by_id(stored["userId"])
        if not user:
            raise UnauthorizedError("User not found")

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
            "refreshToken": new_refresh
        }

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
            "email": user["email"],
            "phone": user["phone"],
            "role": user["role"],
            "avatarUrl": user.get("avatarUrl"),
            "createdAt": user.get("createdAt")
        }


auth_service = AuthService()
