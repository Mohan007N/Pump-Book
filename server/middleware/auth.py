# server/middleware/auth.py — JWT authentication & RBAC dependencies for FastAPI
from typing import Any, Callable, Optional
from fastapi import Header, Depends
from server.config import config
from server.modules.auth.auth_service import auth_service
from server.database.repositories.user_repository import user_repository
from server.utils.errors import UnauthorizedError, ForbiddenError


DEMO_USER = {
    "userId": "user-customer-demo",
    "id": "user-customer-demo",
    "email": "customer@fuelslot.in",
    "role": "customer",
    "name": "Demo Customer"
}


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict[str, Any]:
    """
    Dependency requiring a valid JWT access token.
    If Bearer token is provided, strictly validates JWT, user active status, and single-device session.
    Demo fallback is strictly prohibited in production (allowed only when config.demo_mode_allowed is True).
    """
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        user = dict(auth_service.verify_access_token(token))
        if "userId" in user and "id" not in user:
            user["id"] = user["userId"]
        elif "id" in user and "userId" not in user:
            user["userId"] = user["id"]

        user_id = user.get("id") or user.get("userId")
        db_user = user_repository.find_by_id(user_id) if user_id else None
        if db_user:
            if not db_user.get("isActive", 1):
                raise UnauthorizedError("Account is deactivated")
            # Refresh authoritative role & pumpId from DB (never trust stale/forged JWT claims if DB changed)
            user["role"] = db_user.get("role", user.get("role", "customer"))
            user["pumpId"] = db_user.get("pumpId")

        # ─── Single Active Device Enforcement ────────────────────
        if config.ENFORCE_SINGLE_DEVICE and db_user:
            token_session_id = user.get("sessionId")
            active_session_id = db_user.get("current_session_id")
            if (token_session_id or active_session_id) and token_session_id != active_session_id:
                raise UnauthorizedError(
                    "SESSION_TERMINATED: Your account was logged in on another device or logged out. "
                    "Only one device can be active at a time."
                )

        return user

    if config.demo_mode_allowed:
        return dict(DEMO_USER)

    raise UnauthorizedError("Authentication required. Provide Bearer token.")


async def get_optional_user(authorization: Optional[str] = Header(None)) -> Optional[dict[str, Any]]:
    """Optional user dependency — validates Bearer JWT strictly if supplied; never falls back to demo on invalid JWT."""
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        if not token:
            return None
        try:
            user = dict(auth_service.verify_access_token(token))
            if "userId" in user and "id" not in user:
                user["id"] = user["userId"]
            elif "id" in user and "userId" not in user:
                user["userId"] = user["id"]

            user_id = user.get("id") or user.get("userId")
            db_user = user_repository.find_by_id(user_id) if user_id else None
            if db_user:
                if not db_user.get("isActive", 1):
                    return None
                user["role"] = db_user.get("role", user.get("role", "customer"))
                user["pumpId"] = db_user.get("pumpId")
                if config.ENFORCE_SINGLE_DEVICE:
                    token_session_id = user.get("sessionId")
                    active_session_id = db_user.get("current_session_id")
                    if (token_session_id or active_session_id) and token_session_id != active_session_id:
                        return None
            return user
        except UnauthorizedError:
            return None

    if config.demo_mode_allowed:
        return dict(DEMO_USER)

    return None


def require_roles(*roles: Any) -> Callable:
    """Dependency factory checking user's role against allowed roles."""
    allowed_roles: set[str] = set()
    for r in roles:
        if isinstance(r, (list, tuple, set)):
            for item in r:
                allowed_roles.add(str(item).lower())
        else:
            allowed_roles.add(str(r).lower())

    # Allow internal super_admin / platform_operator / admin aliases equivalently
    internal_admin_aliases = {"super_admin", "platform_operator", "admin"}
    if allowed_roles & internal_admin_aliases:
        allowed_roles.update(internal_admin_aliases)

    async def role_checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        user_role = (user.get("role") or "").lower()
        if allowed_roles and user_role not in allowed_roles:
            raise ForbiddenError(f"Access restricted to roles: {', '.join(sorted(allowed_roles))}")
        return user
    return role_checker
