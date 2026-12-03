# server/database/repositories/user_repository.py
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso


class UserRepository:
    @staticmethod
    def find_by_email(email: str) -> Optional[dict[str, Any]]:
        norm = (email or "").strip().lower()
        if not norm:
            return None
        cursor = get_db().execute("SELECT * FROM users WHERE LOWER(email) = ?", (norm,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_username(username: str) -> Optional[dict[str, Any]]:
        norm = (username or "").strip().lower()
        if not norm:
            return None
        cursor = get_db().execute("SELECT * FROM users WHERE LOWER(username) = ?", (norm,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_id(user_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM users WHERE id = ?", (user_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_phone(phone: str) -> Optional[dict[str, Any]]:
        cleaned = "".join(c for c in (phone or "") if c.isdigit())[-10:]
        cursor = get_db().execute("SELECT * FROM users WHERE phone = ?", (phone,))
        row = cursor.fetchone()
        if row:
            return dict(row)
        if cleaned and len(cleaned) == 10:
            for candidate in get_db().execute("SELECT * FROM users").fetchall():
                c_digits = "".join(c for c in (candidate["phone"] or "") if c.isdigit())[-10:]
                if c_digits == cleaned:
                    return dict(candidate)
        return None

    @staticmethod
    def find_by_identifier(identifier: str) -> Optional[dict[str, Any]]:
        """Resolve a user by email, username, or 10-digit phone number."""
        raw = (identifier or "").strip()
        if not raw:
            return None
        if "@" in raw:
            user = UserRepository.find_by_email(raw)
            if user:
                return user
        user = UserRepository.find_by_username(raw)
        if user:
            return user
        user = UserRepository.find_by_email(raw)
        if user:
            return user
        digits = "".join(c for c in raw if c.isdigit())
        if len(digits) >= 10:
            return UserRepository.find_by_phone(raw)
        return None

    @staticmethod
    def create(user: dict[str, Any]) -> dict[str, Any]:
        db = get_db()
        username = (user.get("username") or "").strip().lower() or None
        email = (user.get("email") or "").strip().lower() or None
        db.execute("""
            INSERT INTO users (id, name, email, username, phone, passwordHash, role, pumpId, avatarUrl)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            user["id"], user["name"], email, username, user.get("phone") or "",
            user["passwordHash"], user.get("role", "customer"),
            user.get("pumpId"), user.get("avatarUrl")
        ))
        db.commit()
        return UserRepository.find_by_id(user["id"])  # type: ignore

    @staticmethod
    def update_last_login(user_id: str) -> None:
        db = get_db()
        db.execute("UPDATE users SET lastLoginAt = ? WHERE id = ?", (now_utc_iso(), user_id))
        db.commit()

    @staticmethod
    def update(user_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
        allowed = {
            "name", "email", "username", "phone", "passwordHash",
            "role", "pumpId", "avatarUrl", "current_session_id",
            "last_login_at", "login_device", "isActive",
        }
        fields = []
        params = []
        for k, v in updates.items():
            if k in allowed:
                fields.append(f"{k} = ?")
                params.append(v)
        if not fields:
            return UserRepository.find_by_id(user_id)
        params.append(user_id)
        db = get_db()
        db.execute(f"UPDATE users SET {', '.join(fields)} WHERE id = ?", tuple(params))
        db.commit()
        return UserRepository.find_by_id(user_id)

    @staticmethod
    def find_all() -> list[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM users ORDER BY createdAt DESC")
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def count_by_role() -> dict[str, int]:
        cursor = get_db().execute("SELECT role, COUNT(*) as count FROM users GROUP BY role")
        return {row["role"]: row["count"] for row in cursor.fetchall()}


class RefreshTokenRepository:
    @staticmethod
    def create(token_id: str, user_id: str, token: str, expires_at: str) -> None:
        db = get_db()
        db.execute("""
            INSERT INTO refresh_tokens (id, userId, token, expiresAt)
            VALUES (?, ?, ?, ?)
        """, (token_id, user_id, token, expires_at))
        db.commit()

    @staticmethod
    def find_by_token(token: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM refresh_tokens WHERE token = ?", (token,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def delete_by_user_id(user_id: str) -> None:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE userId = ?", (user_id,))
        db.commit()

    @staticmethod
    def delete_by_token(token: str) -> None:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE token = ?", (token,))
        db.commit()

    @staticmethod
    def cleanup_expired() -> None:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE expiresAt < ?", (now_utc_iso(),))
        db.commit()


user_repository = UserRepository()
refresh_token_repository = RefreshTokenRepository()
