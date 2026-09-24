# server/modules/payments/payment_routes.py — Razorpay payment API endpoints
from typing import Any, Optional
from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel
from server.middleware.auth import get_current_user
from server.modules.payments.payment_service import payment_service
from server.modules.payments.razorpay_client import razorpay_client
from server.utils.logger import create_logger

log = create_logger("PaymentRoutes")

router = APIRouter(prefix="/payments", tags=["payments"])


class CreateOrderRequest(BaseModel):
    bookingId: str


class VerifyPaymentRequest(BaseModel):
    bookingId: str
    razorpayOrderId: str
    razorpayPaymentId: str
    razorpaySignature: str
    method: Optional[str] = "RAZORPAY"


class PaymentFailRequest(BaseModel):
    bookingId: str
    razorpayOrderId: Optional[str] = None
    errorCode: Optional[str] = None
    errorDescription: Optional[str] = None


@router.post("/create-order", status_code=status.HTTP_201_CREATED)
async def create_payment_order(
    req: CreateOrderRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Create a new Razorpay payment order for an awaiting-payment booking."""
    return payment_service.create_order(
        booking_id=req.bookingId,
        customer_id=user.get("userId"),
    )


@router.post("/verify")
async def verify_payment(
    req: VerifyPaymentRequest,
    _user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Verify Razorpay payment signature and mark booking as confirmed."""
    return payment_service.verify_payment(
        booking_id=req.bookingId,
        razorpay_order_id=req.razorpayOrderId,
        razorpay_payment_id=req.razorpayPaymentId,
        razorpay_signature=req.razorpaySignature,
        method=req.method,
    )


@router.post("/fail")
async def record_payment_failure(
    req: PaymentFailRequest,
    _user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Record customer cancellation or gateway failure for audit and real-time updates."""
    return payment_service.record_failure(
        booking_id=req.bookingId,
        razorpay_order_id=req.razorpayOrderId,
        error_code=req.errorCode,
        error_description=req.errorDescription,
    )


@router.get("/booking/{booking_id}")
async def get_booking_payment(
    booking_id: str,
    _user: dict[str, Any] = Depends(get_current_user),
) -> Optional[dict[str, Any]]:
    """Retrieve transaction audit log for a given booking."""
    return payment_service.get_payment_status(booking_id)


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None, alias="X-Razorpay-Signature"),
) -> dict[str, Any]:
    """Receive asynchronous webhook events from Razorpay."""
    body_bytes = await request.body()
    body_str = body_bytes.decode("utf-8")

    if x_razorpay_signature:
        verified = razorpay_client.verify_webhook_signature(body_str, x_razorpay_signature)
        if not verified:
            log.warn("Invalid Razorpay webhook signature received")
            return {"status": "ignored", "reason": "invalid_signature"}

    try:
        event_data = await request.json()
        event_type = event_data.get("event")
        log.info(f"Received Razorpay webhook: {event_type}")

        if event_type == "payment.captured":
            payment_entity = event_data.get("payload", {}).get("payment", {}).get("entity", {})
            notes = payment_entity.get("notes", {})
            booking_id = notes.get("bookingId")
            order_id = payment_entity.get("order_id")
            payment_id = payment_entity.get("id")

            if booking_id and order_id and payment_id:
                # Synchronize payment status in case client disconnected before callback
                payment_service.verify_payment(
                    booking_id=booking_id,
                    razorpay_order_id=order_id,
                    razorpay_payment_id=payment_id,
                    razorpay_signature="webhook_verified",
                    method=payment_entity.get("method", "RAZORPAY"),
                )

        return {"status": "processed"}
    except Exception as exc:
        log.error(f"Error handling webhook: {exc}")
        return {"status": "error", "message": str(exc)}
