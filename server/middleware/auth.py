# server/middleware/auth.py — JWT authentication & RBAC dependencies for FastAPI
from typing import Any, Callable, Optional
from fastapi import Header, Depends
from server.config import config
from server.modules.auth.auth_service import auth_service
from server.utils.errors import UnauthorizedError, ForbiddenError


DEMO_USER = {
    "userId": "user-customer-demo",
    "email": "customer@fuelslot.in",
    "role": "customer",
    "name": "Mohan K."
}


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict[str, Any]:
    """
    Dependency requiring a valid JWT access token.
    If Bearer token is provided, strictly validates it (raising 401 on failure for token refresh).
    If no token provided and DEMO_MODE is True, falls back to demo customer.
    """
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        return auth_service.verify_access_token(token)

    if config.DEMO_MODE:
        return DEMO_USER

    raise UnauthorizedError("Authentication required. Provide Bearer token.")


async def get_optional_user(authorization: Optional[str] = Header(None)) -> Optional[dict[str, Any]]:
    """Optional user dependency — does not reject request if unauthenticated."""
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        try:
            return auth_service.verify_access_token(token)
        except UnauthorizedError:
            pass

    if config.DEMO_MODE:
        return DEMO_USER

    return None


def require_roles(*roles: str) -> Callable:
    """Dependency factory checking user's role against allowed roles."""
    async def role_checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if roles and user.get("role") not in roles:
            raise ForbiddenError(f"Access restricted to roles: {', '.join(roles)}")
        return user
    return role_checker
