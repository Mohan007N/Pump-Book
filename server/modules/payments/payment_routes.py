# server/modules/payments/payment_routes.py — Razorpay payment API endpoints
import hashlib
import json
from typing import Any, Optional
from fastapi import APIRouter, Depends, Header, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from server.config import config
from server.database.connection import get_db, now_utc_iso
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.payment_repository import payment_repository
from server.middleware.auth import get_current_user, require_roles
from server.middleware.authorization import assert_booking_access, get_normalized_role, is_platform_operator
from server.modules.payments.payment_service import payment_service
from server.modules.payments.razorpay_client import razorpay_client
from server.utils.errors import ForbiddenError, NotFoundError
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


class RefundRequest(BaseModel):
    bookingId: str
    refundAmount: Optional[float] = None
    reason: Optional[str] = "Fueling variance or cancellation"


def _require_owned_booking(booking_id: str, user: dict[str, Any], allow_station_staff: bool = False) -> dict[str, Any]:
    booking = booking_repository.find_by_id(booking_id)
    if not booking:
        raise NotFoundError("Booking", booking_id)
    assert_booking_access(user, booking, allow_station_staff=allow_station_staff)
    return booking


@router.get("/config")
async def get_payment_gateway_config() -> dict[str, Any]:
    """Return server-authoritative Razorpay configuration availability without mock keys."""
    return payment_service.get_payment_config()


@router.post("/refund")
async def refund_payment(
    req: RefundRequest,
    user: dict[str, Any] = Depends(require_roles("owner", "attendant", "super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    """Process a thread-safe refund for a station-owned/admin-authorized booking with duplicate prevention."""
    booking = booking_repository.find_by_id(req.bookingId)
    if not booking:
        raise NotFoundError("Booking", req.bookingId)
    assert_booking_access(user, booking, allow_station_staff=True)
    return payment_service.refund_booking(
        booking_id=req.bookingId,
        refund_amount=req.refundAmount,
        reason=req.reason,
    )


@router.post("/create-order", status_code=status.HTTP_201_CREATED)
async def create_payment_order(
    req: CreateOrderRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Create a new Razorpay payment order for an owned awaiting-payment booking."""
    booking = _require_owned_booking(req.bookingId, user, allow_station_staff=False)
    role = get_normalized_role(user)
    if role not in ("customer",) and not is_platform_operator(user):
        raise ForbiddenError("Only the booking customer can initiate payment for this reservation.")
    return payment_service.create_order(
        booking_id=req.bookingId,
        customer_id=booking.get("customerId") or user.get("userId"),
    )


@router.post("/verify")
async def verify_payment(
    req: VerifyPaymentRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Verify Razorpay payment signature and mark owned booking as confirmed."""
    _require_owned_booking(req.bookingId, user, allow_station_staff=False)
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
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Record customer cancellation or gateway failure for owned booking."""
    _require_owned_booking(req.bookingId, user, allow_station_staff=False)
    return payment_service.record_failure(
        booking_id=req.bookingId,
        razorpay_order_id=req.razorpayOrderId,
        error_code=req.errorCode,
        error_description=req.errorDescription,
    )


@router.get("/booking/{booking_id}")
async def get_booking_payment(
    booking_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> Optional[dict[str, Any]]:
    """Retrieve transaction audit log for a given owned booking."""
    _require_owned_booking(booking_id, user, allow_station_staff=True)
    return payment_service.get_payment_status(booking_id)


@router.get("/booking/{booking_id}/history")
async def get_booking_payment_history(
    booking_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Retrieve full transaction history for an owned booking."""
    _require_owned_booking(booking_id, user, allow_station_staff=True)
    return payment_service.get_payment_history(booking_id)


@router.post("/booking/{booking_id}/reconcile")
async def reconcile_booking_payment(
    booking_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Check gateway order status to recover from interrupted checkout, refresh, or delayed webhooks."""
    _require_owned_booking(booking_id, user, allow_station_staff=False)
    return payment_service.reconcile_booking_payment_status(booking_id)


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None, alias="X-Razorpay-Signature"),
    x_razorpay_event_id: Optional[str] = Header(None, alias="X-Razorpay-Event-Id"),
) -> Any:
    """Receive asynchronous webhook events from Razorpay with raw-body verification & durable event deduplication."""
    body_bytes = await request.body()
    body_str = body_bytes.decode("utf-8")

    # 1. Signature presence check
    if not x_razorpay_signature:
        log.warn("Missing X-Razorpay-Signature header on webhook call")
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"status": "error", "message": "Missing X-Razorpay-Signature header"},
        )

    # 2. Cryptographic HMAC verification against exact raw request body
    verified = razorpay_client.verify_webhook_signature(body_str, x_razorpay_signature)
    if not verified:
        log.warn("Invalid Razorpay webhook signature received; rejecting with 400")
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"status": "error", "message": "Invalid webhook signature"},
        )

    try:
        event_data = json.loads(body_str)
        event_type = event_data.get("event") or "unknown"
        payload = event_data.get("payload", {})
        payment_entity = payload.get("payment", {}).get("entity", {})
        refund_entity = payload.get("refund", {}).get("entity", {})
        order_entity = payload.get("order", {}).get("entity", {})

        order_id = payment_entity.get("order_id") or order_entity.get("id")
        payment_id = payment_entity.get("id") or refund_entity.get("payment_id")
        notes = payment_entity.get("notes") or order_entity.get("notes") or refund_entity.get("notes") or {}
        booking_id = notes.get("bookingId")
        if not booking_id and order_id:
            tx_lookup = payment_repository.find_by_order_id(order_id)
            if tx_lookup:
                booking_id = tx_lookup.get("bookingId")

        # 3. Durable idempotent deduplication using x-razorpay-event-id (or deterministic body hash fallback)
        dedup_event_id = (x_razorpay_event_id or "").strip() or (
            f"sha256:{hashlib.sha256(body_bytes).hexdigest()}"
        )

        db = get_db()
        existing_evt = db.execute(
            "SELECT event_id, status FROM razorpay_webhook_events WHERE event_id = ?",
            (dedup_event_id,),
        ).fetchone()
        if existing_evt:
            log.info(f"Duplicate Razorpay webhook event {dedup_event_id} ({event_type}); returning idempotent 200")
            return {"status": "processed", "idempotent": True, "eventId": dedup_event_id}

        now_iso = now_utc_iso()
        db.execute(
            """
            INSERT INTO razorpay_webhook_events (
                event_id, event_type, payload, status, created_at
            ) VALUES (?, ?, ?, 'RECEIVED', ?)
            """,
            (dedup_event_id, event_type, body_str, now_iso),
        )
        db.commit()

        log.info(f"Processing verified Razorpay webhook event: {event_type} (eventId: {dedup_event_id})")

        if event_type in ("payment.captured", "order.paid") and booking_id and order_id and payment_id:
            payment_service.verify_payment(
                booking_id=booking_id,
                razorpay_order_id=order_id,
                razorpay_payment_id=payment_id,
                razorpay_signature=x_razorpay_signature,
                method=payment_entity.get("method", "RAZORPAY"),
                webhook_verified=True,
                captured_amount_paise=payment_entity.get("amount"),
                captured_currency=payment_entity.get("currency"),
            )
        elif event_type == "payment.failed" and booking_id:
            payment_service.record_failure(
                booking_id=booking_id,
                razorpay_order_id=order_id,
                error_code=payment_entity.get("error_code") or "GATEWAY_FAILED",
                error_description=payment_entity.get("error_description") or "Payment failed at gateway",
            )
        elif event_type in ("refund.processed", "refund.created", "refund.failed") and payment_id:
            refund_id = refund_entity.get("id") or f"rfnd_{dedup_event_id}"
            fallback_status = "failed" if event_type == "refund.failed" else ("pending" if event_type == "refund.created" else "processed")
            payment_service.reconcile_webhook_refund(
                payment_id=payment_id,
                refund_id=refund_id,
                refund_amount_paise=refund_entity.get("amount"),
                refund_status=refund_entity.get("status", fallback_status),
            )

        db.execute(
            "UPDATE razorpay_webhook_events SET status = 'PROCESSED', processed_at = ? WHERE event_id = ?",
            (now_utc_iso(), dedup_event_id),
        )
        db.commit()

        return {"status": "processed", "idempotent": False, "eventId": dedup_event_id}
    except Exception as exc:
        log.error(f"Error handling webhook: {exc}")
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"status": "error", "message": str(exc)},
        )

