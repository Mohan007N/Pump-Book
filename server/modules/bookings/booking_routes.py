# server/modules/bookings/booking_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from server.modules.bookings.booking_service import booking_service
from server.middleware.auth import get_current_user, require_roles
from server.middleware.authorization import (
    assert_booking_access,
    assert_pump_access,
    get_normalized_role,
    get_owner_pump_ids,
    is_platform_operator,
)
from server.utils.errors import ForbiddenError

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
    slotBay: Optional[str] = None
    paymentMethod: Optional[str] = "RAZORPAY"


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
    role = get_normalized_role(user)

    if is_platform_operator(user):
        return booking_service.list_bookings(customer_id=customerId, pump_id=pumpId)

    if role == "owner":
        owned_pumps = get_owner_pump_ids(user)
        if not owned_pumps:
            return []
        if pumpId:
            if pumpId not in owned_pumps:
                raise ForbiddenError("Access denied: You cannot view bookings of another petrol station.")
            return booking_service.list_bookings(pump_id=pumpId)
        results: list[dict[str, Any]] = []
        for pid in owned_pumps:
            results.extend(booking_service.list_bookings(pump_id=pid))
        results.sort(key=lambda b: b.get("createdAt") or "", reverse=True)
        return results

    if role == "attendant":
        attendant_pump = user.get("pumpId")
        if not attendant_pump:
            raise ForbiddenError("Access denied: Attendant is not assigned to any petrol station.")
        if pumpId and pumpId != attendant_pump:
            raise ForbiddenError("Access denied: You cannot view bookings of another petrol station.")
        return booking_service.list_bookings(pump_id=attendant_pump)

    # Customer must NEVER read another customer's bookings via query parameter
    if customerId and customerId != user.get("userId"):
        raise ForbiddenError("Access denied: You can only view your own bookings.")
    return booking_service.list_bookings(customer_id=user.get("userId"))


@router.get("/queue/{pump_id}")
async def get_queue(
    pump_id: str,
    user: Any = Depends(require_roles("attendant", "owner", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    assert_pump_access(user, pump_id)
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
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    booking = booking_service.get_booking_by_id(booking_id)
    assert_booking_access(user, booking, allow_station_staff=True)
    return booking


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
    user: dict[str, Any] = Depends(require_roles("attendant", "owner", "admin", "platform_operator"))
) -> dict[str, Any]:
    role = get_normalized_role(user)
    station_id = req.currentStationId
    if role == "attendant":
        assigned_pump = user.get("pumpId")
        if not assigned_pump:
            raise ForbiddenError("Attendant is not assigned to any petrol station.")
        if station_id and station_id != assigned_pump:
            raise ForbiddenError("Access denied: You cannot verify passes for another petrol station.")
        station_id = assigned_pump
    elif role == "owner":
        owned = get_owner_pump_ids(user)
        if not owned:
            raise ForbiddenError("No petrol station found for this owner account.")
        if station_id:
            if station_id not in owned:
                raise ForbiddenError("Access denied: You do not own this petrol station.")
        elif len(owned) == 1:
            station_id = owned[0]
        else:
            raise ForbiddenError("Station identifier is required when managing multiple stations.")

    return booking_service.verify_qr(req.qrText, station_id, verifier_user=user)


@router.patch("/{booking_id}/status")
async def update_status(
    booking_id: str,
    req: UpdateStatusRequest,
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    existing = booking_service.get_booking_by_id(booking_id)
    target = (req.status or "").strip().upper()
    role = get_normalized_role(user)

    if is_platform_operator(user):
        return booking_service.update_status(booking_id, req.status)

    if role == "customer":
        assert_booking_access(user, existing, allow_station_staff=False)
        if target != "ARRIVING":
            raise ForbiddenError("Customers can only mark their own confirmed booking as ARRIVING.")
        return booking_service.update_status(booking_id, "ARRIVING")

    if role in ("owner", "attendant"):
        assert_booking_access(user, existing, allow_station_staff=True)
        return booking_service.update_status(booking_id, req.status)

    raise ForbiddenError("Access denied: Insufficient privileges to update booking status.")


@router.post("/{booking_id}/complete")
async def complete_fueling(
    booking_id: str,
    req: CompleteFuelingRequest,
    user: dict[str, Any] = Depends(require_roles("attendant", "owner", "admin", "platform_operator"))
) -> dict[str, Any]:
    existing = booking_service.get_booking_by_id(booking_id)
    assert_booking_access(user, existing, allow_station_staff=True)
    attendant_name = user.get("name") or req.attendantName or "Forecourt Attendant"
    return booking_service.complete_fueling(booking_id, req.actualAmount, attendant_name)


@router.post("/{booking_id}/cancel")
async def cancel_booking(
    booking_id: str,
    user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    existing = booking_service.get_booking_by_id(booking_id)
    assert_booking_access(user, existing, allow_station_staff=True)
    return booking_service.cancel_booking(booking_id)
