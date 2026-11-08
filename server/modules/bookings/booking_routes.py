# server/modules/bookings/booking_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from server.modules.bookings.booking_service import booking_service
from server.middleware.auth import get_current_user, require_roles

router = APIRouter(prefix="/bookings", tags=["bookings"])


class CreateBookingRequest(BaseModel):
    pump: dict[str, Any]
    date: str
    timeSlot: str
    fuelType: str
    estimatedAmount: float
    customerName: Optional[str] = None
    customerPhone: Optional[str] = None
    vehicleNumber: Optional[str] = None
    vehicleType: Optional[str] = "four_wheeler"
    slotBay: Optional[str] = "Bay 1"
    paymentMethod: Optional[str] = "UPI"


class VerifyQRRequest(BaseModel):
    qrText: str
    currentStationId: Optional[str] = None


class UpdateStatusRequest(BaseModel):
    status: str


class CompleteFuelingRequest(BaseModel):
    actualAmount: float
    attendantName: Optional[str] = None


@router.get("")
async def list_bookings(
    customerId: Optional[str] = None,
    pumpId: Optional[str] = None,
    user: dict[str, Any] = Depends(get_current_user)
) -> list[dict[str, Any]]:
    from server.utils.errors import ForbiddenError
    role = (user.get("role") or "").lower()

    if role == "owner":
        owner_pump = user.get("pumpId")
        if owner_pump:
            if pumpId and pumpId != owner_pump:
                raise ForbiddenError("Access denied: You cannot view bookings of another petrol station.")
            return booking_service.list_bookings(pump_id=owner_pump)
        return booking_service.list_bookings(pump_id=pumpId)

    elif role in ("admin", "platform_operator"):
        return booking_service.list_bookings(customer_id=customerId, pump_id=pumpId)

    elif role == "attendant":
        attendant_pump = user.get("pumpId")
        if attendant_pump:
            if pumpId and pumpId != attendant_pump:
                raise ForbiddenError("Access denied: You cannot view bookings of another petrol station.")
            return booking_service.list_bookings(pump_id=attendant_pump)
        return booking_service.list_bookings(pump_id=pumpId)

    # Default: customer only sees their own bookings
    target_cust = customerId or user.get("userId")
    return booking_service.list_bookings(customer_id=target_cust)


@router.get("/queue/{pump_id}")
async def get_queue(
    pump_id: str,
    user: Any = Depends(require_roles("attendant", "owner", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    from server.utils.errors import ForbiddenError
    role = (user.get("role") or "").lower()

    if role == "attendant":
        if user.get("pumpId") and user.get("pumpId") != pump_id:
            raise ForbiddenError("Access denied: You are only authorized to operate at your assigned station.")
    elif role == "owner":
        if user.get("pumpId") and user.get("pumpId") != pump_id:
            raise ForbiddenError("Access denied: You cannot access queue data for another station.")

    return booking_service.get_queue_for_pump(pump_id)


@router.get("/me")
async def get_my_bookings(
    tab: Optional[str] = Query("all", description="upcoming, completed, cancelled, all"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    user_id = user.get("userId") or user.get("id")
    return booking_service.get_my_bookings(user_id=user_id, tab=tab, page=page, limit=limit)


@router.get("/{booking_id}")
async def get_booking(
    booking_id: str,
    _user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    return booking_service.get_booking_by_id(booking_id)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_booking(
    req: CreateBookingRequest,
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    data = req.model_dump()
    data["customerId"] = user.get("userId")
    if not data.get("customerName"):
        data["customerName"] = user.get("name")
    if not data.get("customerPhone") and user.get("phone"):
        data["customerPhone"] = user.get("phone")
    return booking_service.create_booking(data)


@router.post("/verify")
async def verify_qr(
    req: VerifyQRRequest,
    _user: Any = Depends(require_roles("attendant", "owner", "admin"))
) -> dict[str, Any]:
    return booking_service.verify_qr(req.qrText, req.currentStationId)


@router.patch("/{booking_id}/status")
async def update_status(
    booking_id: str,
    req: UpdateStatusRequest,
    _user: Any = Depends(require_roles("attendant", "owner", "admin"))
) -> dict[str, Any]:
    return booking_service.update_status(booking_id, req.status)


@router.post("/{booking_id}/complete")
async def complete_fueling(
    booking_id: str,
    req: CompleteFuelingRequest,
    _user: Any = Depends(require_roles("attendant", "owner", "admin"))
) -> dict[str, Any]:
    return booking_service.complete_fueling(booking_id, req.actualAmount, req.attendantName)


@router.post("/{booking_id}/cancel")
async def cancel_booking(
    booking_id: str,
    _user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    return booking_service.cancel_booking(booking_id)
