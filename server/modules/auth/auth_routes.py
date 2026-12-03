# server/modules/auth/auth_routes.py — Auth endpoints
from typing import Any, Optional
from fastapi import APIRouter, Depends, status, Request
from pydantic import BaseModel
from server.config import config
from server.modules.auth.auth_service import auth_service
from server.middleware.auth import get_current_user
from server.utils.errors import ForbiddenError

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    name: str
    email: Optional[str] = None
    username: Optional[str] = None
    phone: Optional[str] = ""
    password: str
    role: Optional[str] = "customer"
    inviteCode: Optional[str] = None
    pumpId: Optional[str] = None
    avatarUrl: Optional[str] = None


class LoginRequest(BaseModel):
    identifier: Optional[str] = None
    email: Optional[str] = None
    username: Optional[str] = None
    password: str
    portal: Optional[str] = None


class AttendantActivateRequest(BaseModel):
    inviteCode: str
    email: Optional[str] = None
    username: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = ""
    password: str


class ForgotPasswordRequest(BaseModel):
    identifier: str


class ResetPasswordRequest(BaseModel):
    token: str
    newPassword: str


class ChangePasswordRequest(BaseModel):
    currentPassword: str
    newPassword: str


class RefreshRequest(BaseModel):
    refreshToken: str


class DemoLoginRequest(BaseModel):
    role: Optional[str] = "customer"


class SendOtpRequest(BaseModel):
    phone: str


class VerifyOtpRequest(BaseModel):
    phone: str
    otp: str
    name: Optional[str] = None
    portal: Optional[str] = "customer"


class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None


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


@router.post("/attendant/activate", status_code=status.HTTP_201_CREATED)
async def activate_attendant(req: AttendantActivateRequest, request: Request) -> dict[str, Any]:
    data = req.model_dump()
    data["deviceInfo"] = request.headers.get("user-agent", "Web Browser")
    data["ipAddress"] = request.client.host if request.client else "127.0.0.1"
    return auth_service.activate_attendant_invite(data)


@router.post("/password/forgot")
async def forgot_password(req: ForgotPasswordRequest) -> dict[str, Any]:
    return auth_service.request_password_reset(req.identifier)


@router.post("/password/reset")
async def reset_password(req: ResetPasswordRequest) -> dict[str, Any]:
    return auth_service.reset_password(req.token, req.newPassword)


@router.post("/password/change")
async def change_password(
    req: ChangePasswordRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return auth_service.change_password(user["userId"], req.currentPassword, req.newPassword)


@router.post("/refresh")
async def refresh(req: RefreshRequest, request: Request) -> dict[str, str]:
    device_info = request.headers.get("user-agent", "Web Browser")
    ip_address = request.client.host if request.client else "127.0.0.1"
    return auth_service.refresh(req.refreshToken, device_info=device_info, ip_address=ip_address)


@router.post("/demo-login")
async def demo_login(req: DemoLoginRequest) -> dict[str, Any]:
    if not config.demo_mode_allowed:
        raise ForbiddenError("Demo login is disabled in production.")
    role = (req.role or "customer").lower().strip()
    demo_emails = {
        "customer": "customer@fuelslot.in",
        "attendant": "attendant@fuelslot.in",
        "owner": "owner@fuelslot.in",
        "admin": "admin@fuelslot.in",
    }
    if role not in demo_emails:
        raise ForbiddenError("Invalid role. Allowed roles: customer, attendant, owner.")

    email = demo_emails[role]
    return auth_service.login({"email": email, "password": "Demo@123"})


@router.get("/me")
async def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return auth_service.get_profile(user["userId"])


@router.patch("/me")
async def update_me(
    req: UpdateProfileRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return auth_service.update_profile(user["userId"], req.model_dump(exclude_unset=True))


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
    """Gracefully terminate current session and revoke refresh tokens."""
    return auth_service.logout(user)
