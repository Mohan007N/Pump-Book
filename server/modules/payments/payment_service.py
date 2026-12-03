# server/modules/payments/payment_service.py — Razorpay payment processing business logic
import threading
from typing import Any, Optional
import uuid

from server.config import config
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.payment_repository import payment_repository
from server.modules.payments.razorpay_client import razorpay_client
from server.events.event_bus import event_bus
from server.utils.currency import rupees_to_paise, paise_to_rupees
from server.utils.errors import NotFoundError, ConflictError, ValidationError, PaymentConfigurationError
from server.utils.logger import create_logger

log = create_logger("PaymentService")


class PaymentService:
    _refund_lock = threading.Lock()

    @staticmethod
    def create_order(booking_id: str, customer_id: Optional[str] = None) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        # Disallow order creation on cancelled/expired/completed/refunded bookings
        current_status = booking.get("bookingStatus", "").upper()
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED", "REFUNDED"):
            raise ConflictError(f"Cannot initiate payment for a booking in {current_status} status.")

        if booking.get("paymentStatus") == "PAID":
            raise ConflictError("This booking is already paid.")

        total_amount = float(booking.get("totalPaid", 0.0))
        total_amount_paise = rupees_to_paise(total_amount)
        if total_amount_paise <= 0:
            raise ValidationError("Booking amount must be greater than zero.")

        if not config.RAZORPAY_KEY_ID and (config.is_production or not config.demo_mode_allowed):
            raise PaymentConfigurationError("Razorpay Key ID is not configured on the server.")

        # Payment Idempotency: Check if an active order already exists for this booking
        existing_tx = payment_repository.find_by_booking_id(booking_id)
        if existing_tx:
            if existing_tx.get("status") == "CAPTURED":
                raise ConflictError("This booking is already paid.")
            if existing_tx.get("status") == "CREATED" and existing_tx.get("razorpayOrderId"):
                order_id = existing_tx["razorpayOrderId"]
                log.info(f"Returning existing payment order {order_id} for booking {booking_id} (idempotent)")
                return {
                    "orderId": order_id,
                    "amount": existing_tx["amount"],
                    "amountPaise": rupees_to_paise(existing_tx["amount"]),
                    "currency": existing_tx.get("currency", config.PAYMENT_CURRENCY),
                    "keyId": config.RAZORPAY_KEY_ID or ("rzp_test_fuelslot_demo" if config.demo_mode_allowed else ""),
                    "bookingId": booking_id,
                    "customerName": booking.get("customerName", "Customer"),
                    "customerPhone": booking.get("customerPhone", ""),
                    "pumpName": booking.get("pumpName", "Fuel Station"),
                    "idempotent": True,
                }

        # Create new order in Razorpay from server-calculated amount
        order = razorpay_client.create_order(
            amount_rupees=total_amount,
            currency=config.PAYMENT_CURRENCY,
            receipt=f"rcpt_{booking_id}",
            notes={
                "bookingId": booking_id,
                "pumpId": booking.get("pumpId", ""),
                "customerId": customer_id or booking.get("customerId", ""),
                "vehicleNumber": booking.get("vehicleNumber", ""),
            },
        )

        order_id = order["id"]

        # Persist transaction record
        tx_id = f"pay_{uuid.uuid4().hex[:16]}"
        tx_record = {
            "id": tx_id,
            "bookingId": booking_id,
            "razorpayOrderId": order_id,
            "amount": total_amount,
            "currency": config.PAYMENT_CURRENCY,
            "status": "CREATED",
            "metadata": order,
        }
        payment_repository.create(tx_record)

        # Update booking's razorpayOrderId while preserving AWAITING_PAYMENT status
        booking_repository.update_status(booking_id, booking.get("bookingStatus", "AWAITING_PAYMENT"), {"razorpayOrderId": order_id})

        log.info(f"Created payment order {order_id} for booking {booking_id} (amount: Rs.{total_amount})")

        return {
            "orderId": order_id,
            "amount": total_amount,
            "amountPaise": order["amount"],
            "currency": config.PAYMENT_CURRENCY,
            "keyId": config.RAZORPAY_KEY_ID or ("rzp_test_fuelslot_demo" if config.demo_mode_allowed else ""),
            "bookingId": booking_id,
            "customerName": booking.get("customerName", "Customer"),
            "customerPhone": booking.get("customerPhone", ""),
            "pumpName": booking.get("pumpName", "Fuel Station"),
            "idempotent": False,
        }

    @staticmethod
    def verify_payment(
        booking_id: str,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
        method: Optional[str] = "RAZORPAY",
        webhook_verified: bool = False,
        captured_amount_paise: Optional[int] = None,
    ) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        # Verify stored order ID <-> booking association strictly
        existing_tx = payment_repository.find_by_order_id(razorpay_order_id)
        if not existing_tx:
            raise ValidationError(f"Unknown Razorpay order '{razorpay_order_id}'. Create a server order first.")
        if str(existing_tx.get("bookingId")) != str(booking_id):
            raise ValidationError("Razorpay order does not match the specified booking.")
        if booking.get("razorpayOrderId") and str(booking["razorpayOrderId"]) != str(razorpay_order_id):
            raise ValidationError("Booking order reference mismatch.")

        if captured_amount_paise is not None:
            expected_paise = rupees_to_paise(float(existing_tx.get("amount", 0.0)))
            if int(captured_amount_paise) < expected_paise:
                raise ValidationError(
                    f"Captured amount ({captured_amount_paise} paise) is less than required order amount ({expected_paise} paise)."
                )

        # Idempotency check: If already confirmed with captured payment, return existing state safely
        if (
            existing_tx.get("status") == "CAPTURED"
            and booking.get("bookingStatus") == "CONFIRMED"
        ):
            log.info(f"Duplicate verify_payment called for booking {booking_id} (already CAPTURED, idempotent return)")
            return {
                "verified": True,
                "booking": booking,
                "paymentId": existing_tx.get("razorpayPaymentId") or razorpay_payment_id,
                "orderId": razorpay_order_id,
                "idempotent": True,
            }

        # Prevent payment verification on terminal invalid states
        current_status = booking.get("bookingStatus", "").upper()
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED", "REFUNDED"):
            raise ConflictError(f"Cannot verify payment for a booking in {current_status} status.")

        # Signature verification (Server-Side)
        if not webhook_verified:
            valid = razorpay_client.verify_payment_signature(
                razorpay_order_id=razorpay_order_id,
                razorpay_payment_id=razorpay_payment_id,
                razorpay_signature=razorpay_signature,
            )
        else:
            valid = True

        if not valid:
            # Record failed attempt
            payment_repository.update_by_order_id(
                razorpay_order_id,
                {
                    "status": "FAILED",
                    "errorCode": "SIGNATURE_MISMATCH",
                    "errorDescription": "Cryptographic signature mismatch on payment callback",
                },
            )
            event_bus.emit("payment.failed", {
                "bookingId": booking_id,
                "orderId": razorpay_order_id,
                "reason": "SIGNATURE_MISMATCH",
                "customerId": booking.get("customerId"),
            })
            raise ValidationError("Payment signature verification failed. Possible tampering detected.")

        # Payment is cryptographically verified
        payment_repository.update_by_order_id(
            razorpay_order_id,
            {
                "status": "CAPTURED",
                "razorpayPaymentId": razorpay_payment_id,
                "razorpaySignature": razorpay_signature,
                "method": method,
                "webhookVerified": 1 if webhook_verified else 0,
            },
        )

        # Issue opaque single-use QR pass ONLY upon confirmed payment
        from server.modules.bookings.booking_service import BookingService
        extra_updates: dict[str, Any] = {
            "paymentStatus": "PAID",
            "paymentMethod": method or "RAZORPAY",
        }
        if not booking.get("qrTokenHash"):
            qr_payload, qr_hash = BookingService.issue_opaque_qr_token()
            extra_updates["qrPayload"] = qr_payload
            extra_updates["qrTokenHash"] = qr_hash

        # Update booking to CONFIRMED & PAID
        updated_booking = booking_repository.update_status(
            booking_id,
            "CONFIRMED",
            extra_updates,
        )

        # Broadcast payment verification event (Only once on transition)
        event_bus.emit("payment.verified", {
            "booking": updated_booking,
            "bookingId": booking_id,
            "orderId": razorpay_order_id,
            "paymentId": razorpay_payment_id,
            "amount": booking.get("totalPaid"),
            "pumpId": booking.get("pumpId"),
            "customerId": booking.get("customerId"),
        })

        log.info(f"Payment verified successfully for booking {booking_id} (Payment ID: {razorpay_payment_id})")

        return {
            "verified": True,
            "booking": updated_booking,
            "paymentId": razorpay_payment_id,
            "orderId": razorpay_order_id,
            "idempotent": False,
        }

    @staticmethod
    def record_failure(
        booking_id: str,
        razorpay_order_id: Optional[str] = None,
        error_code: Optional[str] = None,
        error_description: Optional[str] = None,
    ) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)

        # Out-of-order safety: never downgrade an already captured/confirmed payment
        if booking and (booking.get("paymentStatus") or "").upper() == "PAID":
            return {"recorded": False, "reason": "ALREADY_PAID"}

        if razorpay_order_id:
            tx = payment_repository.find_by_order_id(razorpay_order_id)
            if tx and str(tx.get("bookingId")) == str(booking_id) and tx.get("status") != "CAPTURED":
                payment_repository.update_by_order_id(
                    razorpay_order_id,
                    {
                        "status": "FAILED",
                        "errorCode": error_code or "PAYMENT_CANCELLED",
                        "errorDescription": error_description or "Payment was cancelled or failed by user",
                    },
                )

        event_bus.emit("payment.failed", {
            "bookingId": booking_id,
            "orderId": razorpay_order_id,
            "errorCode": error_code,
            "errorDescription": error_description,
            "customerId": booking.get("customerId") if booking else None,
            "pumpId": booking.get("pumpId") if booking else None,
        })

        log.warn(f"Payment failed recorded for booking {booking_id}: {error_code} - {error_description}")
        return {"recorded": True}

    @classmethod
    def refund_booking(
        cls,
        booking_id: str,
        refund_amount: Optional[float] = None,
        reason: Optional[str] = "Fueling variance or cancellation",
    ) -> dict[str, Any]:
        """Issue a refund for a captured booking. Thread-safe and duplicate-proof."""
        with cls._refund_lock:
            tx = payment_repository.find_by_booking_id(booking_id)
            if not tx or not tx.get("razorpayPaymentId"):
                log.warn(f"No captured payment transaction found to refund for booking {booking_id}")
                return {"refunded": False, "reason": "NO_CAPTURED_TRANSACTION"}

            # Duplicate Refund Prevention
            if tx.get("refundStatus") in ("processed", "completed") or tx.get("refundId"):
                log.info(f"Duplicate refund request rejected for booking {booking_id}. Refund already issued: {tx.get('refundId')}")
                return {
                    "refunded": False,
                    "reason": "ALREADY_REFUNDED",
                    "refundId": tx.get("refundId"),
                    "refundAmount": tx.get("refundAmount"),
                }

            # Exact Financial validation in Paise
            total_paid_paise = rupees_to_paise(tx["amount"])
            if refund_amount is not None:
                req_refund_paise = rupees_to_paise(refund_amount)
                if req_refund_paise > total_paid_paise:
                    raise ValidationError(
                        f"Refund amount (Rs.{refund_amount}) exceeds total paid amount (Rs.{tx['amount']})."
                    )
                effective_refund_rupees = paise_to_rupees(req_refund_paise)
            else:
                effective_refund_rupees = tx["amount"]

            refund = razorpay_client.refund_payment(
                payment_id=tx["razorpayPaymentId"],
                amount_rupees=effective_refund_rupees,
                notes={"bookingId": booking_id, "reason": reason or ""},
            )

            payment_repository.update(
                tx["id"],
                {
                    "refundId": refund.get("id"),
                    "refundAmount": effective_refund_rupees,
                    "refundStatus": refund.get("status", "processed"),
                },
            )

            booking = booking_repository.find_by_id(booking_id)
            current_status = (booking.get("bookingStatus") or "REFUNDED").upper() if booking else "REFUNDED"
            # Preserve COMPLETED / CANCELLED / EXPIRED status instead of overwriting cancelled bookings as COMPLETED
            target_status = current_status if current_status in ("COMPLETED", "CANCELLED", "EXPIRED") else "REFUNDED"

            booking_repository.update_status(
                booking_id,
                target_status,
                {
                    "refundAmount": effective_refund_rupees,
                    "paymentStatus": "REFUNDED",
                },
            )

            log.info(f"Refund {refund.get('id')} processed for booking {booking_id}: Rs.{effective_refund_rupees}")
            return {"refunded": True, "refund": refund, "refundAmount": effective_refund_rupees}

    @staticmethod
    def get_payment_status(booking_id: str) -> Optional[dict[str, Any]]:
        return payment_repository.find_by_booking_id(booking_id)

    @staticmethod
    def get_payment_history(booking_id: str) -> list[dict[str, Any]]:
        return payment_repository.list_by_booking_id(booking_id)

    @staticmethod
    def reconcile_webhook_refund(
        payment_id: str,
        refund_id: str,
        refund_amount_paise: Optional[int] = None,
        refund_status: str = "processed",
    ) -> None:
        tx = payment_repository.find_by_payment_id(payment_id)
        if not tx:
            return
        refund_rupees = paise_to_rupees(refund_amount_paise) if refund_amount_paise is not None else tx.get("refundAmount") or tx["amount"]
        payment_repository.update(
            tx["id"],
            {
                "refundId": refund_id,
                "refundAmount": refund_rupees,
                "refundStatus": refund_status,
            },
        )
        booking = booking_repository.find_by_id(tx["bookingId"])
        if booking:
            curr = (booking.get("bookingStatus") or "REFUNDED").upper()
            target = curr if curr in ("COMPLETED", "CANCELLED", "EXPIRED") else "REFUNDED"
            booking_repository.update_status(
                tx["bookingId"],
                target,
                {"refundAmount": refund_rupees, "paymentStatus": "REFUNDED"},
            )


payment_service = PaymentService()

