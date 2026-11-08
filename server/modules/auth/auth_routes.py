# server/modules/auth/auth_routes.py — Auth endpoints
from typing import Any, Optional
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from server.modules.auth.auth_service import auth_service
from server.middleware.auth import get_current_user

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
async def verify_otp(req: VerifyOtpRequest) -> dict[str, Any]:
    from server.modules.auth.otp_service import otp_service
    return otp_service.verify_otp(req.phone, req.otp, req.name, req.portal)


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(req: RegisterRequest) -> dict[str, Any]:
    return auth_service.register(req.model_dump())


@router.post("/login")
async def login(req: LoginRequest) -> dict[str, Any]:
    return auth_service.login(req.model_dump())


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
