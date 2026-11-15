# server/modules/auth/auth_routes.py — Auth endpoints
from typing import Any, Optional
from fastapi import APIRouter, Depends, status, Request
from pydantic import BaseModel
from server.modules.auth.auth_service import auth_service
from server.middleware.auth import get_current_user
from server.utils.errors import ForbiddenError

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    name: str
    email: str
    phone: str
    password: str
    role: Optional[str] = "customer"
    pumpId: Optional[str] = None
    avatarUrl: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class RefreshRequest(BaseModel):
    refreshToken: str


class DemoLoginRequest(BaseModel):
    role: Optional[str] = "customer"


class SendOtpRequest(BaseModel):
    phone: str


from server.utils.errors import ForbiddenError

class VerifyOtpRequest(BaseModel):
    phone: str
    otp: str
    name: Optional[str] = None
    portal: Optional[str] = "customer"


@router.post("/otp/send")
async def send_otp(req: SendOtpRequest) -> dict[str, Any]:
    from server.modules.auth.otp_service import otp_service
    return otp_service.send_otp(req.phone)


@router.post("/otp/verify")
async def verify_otp(req: VerifyOtpRequest, request: Request) -> dict[str, Any]:
    from server.modules.auth.otp_service import otp_service
    device_info = request.headers.get("user-agent", "Web Browser")
    ip_address = request.client.host if request.client else "127.0.0.1"
    return otp_service.verify_otp(
        phone=req.phone,
        otp=req.otp,
        name=req.name,
        portal=req.portal,
        device_info=device_info,
        ip_address=ip_address,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(req: RegisterRequest, request: Request) -> dict[str, Any]:
    data = req.model_dump()
    data["deviceInfo"] = request.headers.get("user-agent", "Web Browser")
    data["ipAddress"] = request.client.host if request.client else "127.0.0.1"
    return auth_service.register(data)


@router.post("/login")
async def login(req: LoginRequest, request: Request) -> dict[str, Any]:
    data = req.model_dump()
    data["deviceInfo"] = request.headers.get("user-agent", "Web Browser")
    data["ipAddress"] = request.client.host if request.client else "127.0.0.1"
    return auth_service.login(data)


@router.post("/refresh")
async def refresh(req: RefreshRequest) -> dict[str, str]:
    return auth_service.refresh(req.refreshToken)


@router.post("/demo-login")
async def demo_login(req: DemoLoginRequest) -> dict[str, Any]:
    role = (req.role or "customer").lower().strip()
    demo_emails = {
        "customer": "customer@fuelslot.in",
        "attendant": "attendant@fuelslot.in",
        "owner": "owner@fuelslot.in",
        "admin": "admin@fuelslot.in",
    }
    if role not in demo_emails:
        raise ForbiddenError("Invalid role. Allowed roles: customer, attendant, owner, admin.")

    email = demo_emails[role]
    return auth_service.login({"email": email, "password": "Demo@123"})


@router.get("/me")
async def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return auth_service.get_profile(user["userId"])


@router.get("/session/status")
async def session_status(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Check if current device session is valid and active."""
    return {
        "isActive": True,
        "userId": user.get("id") or user.get("userId"),
        "sessionId": user.get("sessionId"),
        "role": user.get("role"),
    }


@router.post("/logout")
async def logout(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Gracefully terminate current session."""
    from server.database.connection import get_db
    try:
        db = get_db()
        user_id = user.get("id") or user.get("userId")
        session_id = user.get("sessionId")
        if session_id:
            db.execute("UPDATE user_sessions SET is_active = 0, revoked_at = datetime('now') WHERE session_id = ?", (session_id,))
        if user_id:
            db.execute("UPDATE users SET current_session_id = NULL WHERE id = ?", (user_id,))
        db.commit()
    except Exception:
        pass
    return {"success": True, "message": "Logged out successfully"}
