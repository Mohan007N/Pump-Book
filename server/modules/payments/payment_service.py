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
from server.utils.errors import NotFoundError, ConflictError, ValidationError
from server.utils.logger import create_logger

log = create_logger("PaymentService")


class PaymentService:
    _refund_lock = threading.Lock()

    @staticmethod
    def create_order(booking_id: str, customer_id: Optional[str] = None) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        # Disallow order creation on cancelled/expired/completed bookings
        current_status = booking.get("bookingStatus", "").upper()
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED"):
            raise ConflictError(f"Cannot initiate payment for a booking in {current_status} status.")

        if booking.get("paymentStatus") == "PAID":
            raise ConflictError("This booking is already paid.")

        total_amount = float(booking.get("totalPaid", 0.0))
        total_amount_paise = rupees_to_paise(total_amount)
        if total_amount_paise <= 0:
            raise ValidationError("Booking amount must be greater than zero.")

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

        # Create new order in Razorpay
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

        # Update booking's razorpayOrderId
        booking_repository.update_status(booking_id, booking.get("bookingStatus", "INITIATED"), {"razorpayOrderId": order_id})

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
    ) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        # Idempotency check: If already confirmed with captured payment, return existing state safely
        existing_tx = payment_repository.find_by_order_id(razorpay_order_id)
        if (
            existing_tx
            and existing_tx.get("status") == "CAPTURED"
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
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED"):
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


        # Update booking to CONFIRMED & PAID
        updated_booking = booking_repository.update_status(
            booking_id,
            "CONFIRMED",
            {"paymentStatus": "PAID", "paymentMethod": method or "RAZORPAY"}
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

        if razorpay_order_id:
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

            booking_repository.update_status(
                booking_id,
                "COMPLETED",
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


payment_service = PaymentService()

