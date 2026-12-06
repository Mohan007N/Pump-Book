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
from server.utils.errors import (
    AppError,
    ConflictError,
    NotFoundError,
    PaymentConfigurationError,
    ServiceUnavailableError,
    ValidationError,
)
from server.utils.logger import create_logger

log = create_logger("PaymentService")


class PaymentService:
    _refund_lock = threading.Lock()

    @staticmethod
    def get_payment_config() -> dict[str, Any]:
        configured = config.is_razorpay_configured
        return {
            "gatewayConfigured": configured,
            "paymentMode": config.PAYMENT_MODE,
            "currency": config.PAYMENT_CURRENCY,
            "keyId": config.RAZORPAY_KEY_ID if configured else None,
        }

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

        if not config.is_razorpay_configured and (
            config.is_production or not config.demo_mode_allowed or not config.is_testing
        ):
            raise PaymentConfigurationError(
                "Razorpay payment gateway credentials are not configured on the server."
            )

        effective_key_id = (
            config.RAZORPAY_KEY_ID
            if config.is_razorpay_configured
            else ("rzp_test_fuelslot_demo" if (config.is_testing and config.demo_mode_allowed) else "")
        )

        # Payment Idempotency & Refresh Recovery: Check if an active order already exists
        existing_tx = payment_repository.find_by_booking_id(booking_id)
        if existing_tx:
            if existing_tx.get("status") == "CAPTURED":
                raise ConflictError("This booking is already paid.")
            if existing_tx.get("status") == "CREATED" and existing_tx.get("razorpayOrderId"):
                order_id = existing_tx["razorpayOrderId"]
                # Recover captured payment if customer paid before page reload / callback loss
                if razorpay_client.is_live:
                    reconciled = PaymentService.reconcile_booking_payment_status(booking_id)
                    if reconciled.get("paid"):
                        raise ConflictError("This booking payment was already captured at gateway.")
                log.info(f"Returning existing payment order {order_id} for booking {booking_id} (idempotent)")
                return {
                    "orderId": order_id,
                    "amount": existing_tx["amount"],
                    "amountPaise": rupees_to_paise(existing_tx["amount"]),
                    "currency": existing_tx.get("currency", config.PAYMENT_CURRENCY),
                    "keyId": effective_key_id,
                    "bookingId": booking_id,
                    "customerName": booking.get("customerName", "Customer"),
                    "customerPhone": booking.get("customerPhone", ""),
                    "pumpName": booking.get("pumpName", "Fuel Station"),
                    "idempotent": True,
                }

        # Create new order in Razorpay from server-calculated amount
        try:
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
        except AppError:
            raise
        except Exception as exc:
            log.error(f"Razorpay create_order failed for booking {booking_id}: {exc}")
            raise ServiceUnavailableError("Payment gateway timed out or is temporarily unavailable. Please retry.") from exc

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
            "keyId": effective_key_id,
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
        captured_currency: Optional[str] = None,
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

        expected_paise = rupees_to_paise(float(existing_tx.get("amount", 0.0)))
        expected_currency = (existing_tx.get("currency") or config.PAYMENT_CURRENCY).upper()

        if captured_currency and captured_currency.strip().upper() != expected_currency:
            raise ValidationError(
                f"Payment currency ({captured_currency}) does not match expected currency ({expected_currency})."
            )

        if captured_amount_paise is not None:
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

        # Live gateway verification of captured amount, currency, and order association
        if razorpay_client.is_live and not webhook_verified:
            gw_payment = razorpay_client.fetch_payment(razorpay_payment_id)
            if gw_payment:
                if str(gw_payment.get("order_id") or "") != str(razorpay_order_id):
                    raise ValidationError("Razorpay payment entity order_id does not match expected order.")
                gw_currency = (gw_payment.get("currency") or "").upper()
                if gw_currency and gw_currency != expected_currency:
                    raise ValidationError(f"Razorpay payment currency mismatch ({gw_currency} != {expected_currency}).")
                gw_status = (gw_payment.get("status") or "").lower()
                if gw_status not in ("captured", "authorized"):
                    raise ValidationError(f"Razorpay payment is in non-captured status '{gw_status}'.")
                gw_amount = int(gw_payment.get("amount") or 0)
                if gw_amount < expected_paise:
                    raise ValidationError(
                        f"Gateway payment amount ({gw_amount} paise) is less than required order amount ({expected_paise} paise)."
                    )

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
        """
        Durable, concurrency-safe refund workflow:
        1. Short DB transaction checks payment & active refund_operations row (with FOR UPDATE on PG),
           creates REFUND_PENDING -> REFUND_PROCESSING operation, and commits BEFORE gateway I/O.
        2. Calls Razorpay refund API outside any open DB transaction.
        3. Short DB transaction reconciles REFUNDED or REFUND_FAILED without premature REFUNDED state.
        """
        from server.database.connection import row_lock_clause, transaction
        from server.database.repositories.refund_repository import refund_repository

        idempotency_key = f"refund:{booking_id}"
        reconcile_needed = False
        reconcile_gateway_refund_id: Optional[str] = None
        refund_op_id: Optional[str] = None
        razorpay_payment_id: Optional[str] = None
        effective_refund_rupees: float = 0.0
        tx_id: Optional[str] = None

        with cls._refund_lock:
            with transaction(immediate=True) as db:
                row = db.execute(
                    f"SELECT * FROM payment_transactions WHERE bookingId = ? ORDER BY createdAt DESC LIMIT 1{row_lock_clause()}",
                    (booking_id,),
                ).fetchone()
                if not row:
                    log.warn(f"No captured payment transaction found to refund for booking {booking_id}")
                    return {"refunded": False, "reason": "NO_CAPTURED_TRANSACTION"}
                tx = dict(row)
                if not tx.get("razorpayPaymentId"):
                    log.warn(f"No captured payment transaction found to refund for booking {booking_id}")
                    return {"refunded": False, "reason": "NO_CAPTURED_TRANSACTION"}

                # Check durable refund_operations table & legacy tx columns for duplicates or interrupted runs
                existing_op = refund_repository.find_active_or_completed(booking_id, lock=True)
                if existing_op:
                    st = existing_op["status"]
                    if st == "REFUNDED":
                        return {
                            "refunded": False,
                            "reason": "ALREADY_REFUNDED",
                            "refundId": existing_op.get("gatewayRefundId") or tx.get("refundId"),
                            "refundAmount": existing_op.get("amount"),
                            "refundOperationStatus": "REFUNDED",
                        }
                    # Interrupted/in-flight refund (e.g. crash between gateway HTTP call and DB commit):
                    # exit DB lock and reconcile against Razorpay gateway status before retrying.
                    reconcile_needed = True
                    reconcile_gateway_refund_id = existing_op.get("gatewayRefundId")
                    refund_op_id = existing_op["id"]
                    razorpay_payment_id = tx["razorpayPaymentId"]
                    effective_refund_rupees = float(existing_op["amount"])
                    tx_id = tx["id"]
                else:
                    if tx.get("refundStatus") in ("processed", "completed") or tx.get("refundId"):
                        log.info(f"Duplicate refund request rejected for booking {booking_id}. Refund already issued: {tx.get('refundId')}")
                        return {
                            "refunded": False,
                            "reason": "ALREADY_REFUNDED",
                            "refundId": tx.get("refundId"),
                            "refundAmount": tx.get("refundAmount"),
                        }

                    total_paid_paise = rupees_to_paise(tx["amount"])
                    if refund_amount is not None:
                        req_refund_paise = rupees_to_paise(refund_amount)
                        if req_refund_paise > total_paid_paise:
                            raise ValidationError(
                                f"Refund amount (Rs.{refund_amount}) exceeds total paid amount (Rs.{tx['amount']})."
                            )
                        effective_refund_rupees = paise_to_rupees(req_refund_paise)
                        effective_refund_paise = req_refund_paise
                    else:
                        effective_refund_rupees = float(tx["amount"])
                        effective_refund_paise = total_paid_paise

                    # Record durable refund operation BEFORE external gateway HTTP call
                    existing_failed = refund_repository.find_by_idempotency_key(idempotency_key)
                    if existing_failed and existing_failed.get("status") == "REFUND_FAILED":
                        refund_op_id = existing_failed["id"]
                        refund_repository.mark_processing(refund_op_id)
                    else:
                        refund_op_id = f"rfop_{uuid.uuid4().hex[:16]}"
                        try:
                            refund_repository.create({
                                "id": refund_op_id,
                                "idempotencyKey": idempotency_key,
                                "bookingId": booking_id,
                                "paymentTransactionId": tx["id"],
                                "razorpayPaymentId": tx["razorpayPaymentId"],
                                "amount": effective_refund_rupees,
                                "amountPaise": effective_refund_paise,
                                "currency": tx.get("currency", config.PAYMENT_CURRENCY),
                                "status": "REFUND_PENDING",
                                "reason": reason or "",
                            })
                        except Exception as exc:
                            err_lower = str(exc).lower()
                            if "unique" in err_lower or "duplicate" in err_lower:
                                return {"refunded": False, "reason": "REFUND_IN_PROGRESS"}
                            raise
                        refund_repository.mark_processing(refund_op_id)

                    booking_repository.update_status(
                        booking_id,
                        (booking_repository.find_by_id(booking_id) or {}).get("bookingStatus", "REFUND_PENDING"),
                        {"paymentStatus": "REFUND_PENDING", "refundAmount": effective_refund_rupees},
                    )
                    razorpay_payment_id = tx["razorpayPaymentId"]
                    tx_id = tx["id"]

        # 1b. Crash recovery path: reconcile uncertain REFUND_PENDING/REFUND_PROCESSING against Razorpay outside DB tx
        refund: Optional[dict[str, Any]] = None
        reconciled_from_gateway = False
        if reconcile_needed:
            try:
                gateway_refunds = razorpay_client.fetch_payment_refunds(razorpay_payment_id or "")
            except Exception as exc:
                with transaction(immediate=True):
                    if refund_op_id:
                        refund_repository.mark_failed(refund_op_id, "GATEWAY_RECONCILE_ERROR", str(exc))
                raise

            matched_processed = None
            matched_pending = None
            for item in gateway_refunds:
                item_id = item.get("id")
                item_notes = item.get("notes") or {}
                same_target = (
                    (reconcile_gateway_refund_id and item_id == reconcile_gateway_refund_id)
                    or str(item_notes.get("bookingId") or "") == str(booking_id)
                    or (
                        not item_notes.get("bookingId")
                        and rupees_to_paise(effective_refund_rupees) == int(item.get("amount") or 0)
                    )
                )
                if not same_target:
                    continue
                item_st = (item.get("status") or "").lower()
                if item_st == "processed":
                    matched_processed = item
                    break
                if item_st in ("pending", "created"):
                    matched_pending = item

            if matched_processed:
                refund = matched_processed
                reconciled_from_gateway = True
            elif matched_pending:
                gw_id = matched_pending.get("id")
                if gw_id and refund_op_id:
                    with transaction(immediate=True):
                        refund_repository.update_gateway_reference(refund_op_id, gw_id)
                return {
                    "refunded": False,
                    "reason": "REFUND_IN_PROGRESS",
                    "refundOperationId": refund_op_id,
                    "refundOperationStatus": "REFUND_PROCESSING",
                    "gatewayRefundId": gw_id,
                }
            else:
                # Gateway confirmed no processed/pending refund exists (crash occurred prior to gateway creation)
                if refund_op_id:
                    with transaction(immediate=True):
                        refund_repository.mark_processing(refund_op_id)

        # 2. Execute external Razorpay HTTP request OUTSIDE any open database transaction
        if refund is None:
            try:
                refund = razorpay_client.refund_payment(
                    payment_id=razorpay_payment_id,
                    amount_rupees=effective_refund_rupees,
                    notes={"bookingId": booking_id, "reason": reason or ""},
                )
            except Exception as exc:
                with transaction(immediate=True):
                    if refund_op_id:
                        refund_repository.mark_failed(refund_op_id, "GATEWAY_ERROR", str(exc))
                    if tx_id:
                        payment_repository.update(tx_id, {"refundStatus": "failed"})
                log.error(f"Gateway refund failed for booking {booking_id}: {exc}")
                raise

        # 3. Reconcile gateway outcome atomically without prematurely marking REFUNDED on pending status
        gateway_refund_id = refund.get("id") or f"rfnd_{uuid.uuid4().hex[:12]}"
        gateway_refund_status = (refund.get("status") or "processed").strip().lower()
        if gateway_refund_status in ("pending", "created"):
            with transaction(immediate=True):
                if refund_op_id:
                    refund_repository.update_gateway_reference(refund_op_id, gateway_refund_id)
                if tx_id:
                    payment_repository.update(
                        tx_id,
                        {
                            "refundId": gateway_refund_id,
                            "refundAmount": effective_refund_rupees,
                            "refundStatus": gateway_refund_status,
                        },
                    )
            return {
                "refunded": False,
                "reason": "REFUND_IN_PROGRESS",
                "refund": refund,
                "refundOperationId": refund_op_id,
                "refundOperationStatus": "REFUND_PROCESSING",
                "gatewayRefundId": gateway_refund_id,
            }

        if gateway_refund_status == "failed":
            with transaction(immediate=True):
                if refund_op_id:
                    refund_repository.mark_failed(refund_op_id, "GATEWAY_FAILED", "Gateway returned failed refund status")
                if tx_id:
                    payment_repository.update(tx_id, {"refundStatus": "failed"})
            return {
                "refunded": False,
                "reason": "REFUND_FAILED",
                "refund": refund,
                "refundOperationId": refund_op_id,
                "refundOperationStatus": "REFUND_FAILED",
            }

        with transaction(immediate=True):
            if refund_op_id:
                refund_repository.mark_refunded(refund_op_id, gateway_refund_id)
            if tx_id:
                payment_repository.update(
                    tx_id,
                    {
                        "refundId": gateway_refund_id,
                        "refundAmount": effective_refund_rupees,
                        "refundStatus": gateway_refund_status,
                    },
                )

            booking = booking_repository.find_by_id(booking_id)
            current_status = (booking.get("bookingStatus") or "REFUNDED").upper() if booking else "REFUNDED"
            target_status = current_status if current_status in ("COMPLETED", "CANCELLED", "EXPIRED") else "REFUNDED"

            booking_repository.update_status(
                booking_id,
                target_status,
                {
                    "refundAmount": effective_refund_rupees,
                    "paymentStatus": "REFUNDED",
                },
            )

        log.info(f"Refund {gateway_refund_id} processed for booking {booking_id}: Rs.{effective_refund_rupees}")
        return {
            "refunded": True,
            "reconciledFromGateway": reconciled_from_gateway,
            "refund": refund,
            "refundAmount": effective_refund_rupees,
            "refundOperationId": refund_op_id,
            "refundOperationStatus": "REFUNDED",
        }

    @staticmethod
    def reconcile_booking_payment_status(booking_id: str) -> dict[str, Any]:
        """
        Reconcile payment status for interrupted checkouts, page reloads, or delayed webhooks.
        Checks local DB first, then queries Razorpay order payments when live credentials are active.
        """
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        tx = payment_repository.find_by_booking_id(booking_id)
        if (booking.get("paymentStatus") or "").upper() == "PAID" and booking.get("bookingStatus") in (
            "CONFIRMED", "ARRIVING", "ARRIVED", "QR_VALIDATED", "FUELING", "COMPLETED"
        ):
            return {"reconciled": True, "paid": True, "booking": booking, "payment": tx}

        order_id = (tx or {}).get("razorpayOrderId") or booking.get("razorpayOrderId")
        if order_id and razorpay_client.is_live:
            try:
                payments = razorpay_client.fetch_order_payments(order_id)
                for p in payments:
                    p_status = (p.get("status") or "").lower()
                    if p_status in ("captured", "authorized"):
                        ver = PaymentService.verify_payment(
                            booking_id=booking_id,
                            razorpay_order_id=order_id,
                            razorpay_payment_id=p.get("id", ""),
                            razorpay_signature="",
                            method=p.get("method", "RAZORPAY"),
                            webhook_verified=True,
                            captured_amount_paise=p.get("amount"),
                            captured_currency=p.get("currency"),
                        )
                        return {
                            "reconciled": True,
                            "paid": True,
                            "booking": ver.get("booking"),
                            "payment": payment_repository.find_by_booking_id(booking_id),
                        }
            except Exception as exc:
                log.warn(f"Gateway order reconciliation check failed for booking {booking_id}: {exc}")

        return {
            "reconciled": False,
            "paid": False,
            "booking": booking,
            "payment": tx,
        }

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
        from server.database.connection import transaction
        from server.database.repositories.refund_repository import refund_repository

        tx = payment_repository.find_by_payment_id(payment_id)
        if not tx:
            return
        norm_status = (refund_status or "processed").strip().lower()
        refund_rupees = paise_to_rupees(refund_amount_paise) if refund_amount_paise is not None else tx.get("refundAmount") or tx["amount"]

        with transaction(immediate=True):
            ops = refund_repository.find_for_booking(tx["bookingId"], lock=True)
            op = ops[0] if ops else None
            if not op:
                op_id = f"rfop_{uuid.uuid4().hex[:16]}"
                op = refund_repository.create({
                    "id": op_id,
                    "idempotencyKey": f"refund:{tx['bookingId']}",
                    "bookingId": tx["bookingId"],
                    "paymentTransactionId": tx["id"],
                    "razorpayPaymentId": payment_id,
                    "gatewayRefundId": refund_id,
                    "amount": float(refund_rupees),
                    "amountPaise": rupees_to_paise(float(refund_rupees)),
                    "currency": tx.get("currency", config.PAYMENT_CURRENCY),
                    "status": "REFUND_PENDING",
                    "reason": "Webhook refund notification",
                })

            if norm_status in ("failed",):
                refund_repository.mark_failed(op["id"], "WEBHOOK_FAILED", "Razorpay webhook reported refund failure")
                payment_repository.update(tx["id"], {"refundStatus": "failed"})
                return

            if norm_status in ("pending", "created"):
                refund_repository.update_gateway_reference(op["id"], refund_id)
                payment_repository.update(
                    tx["id"],
                    {
                        "refundId": refund_id,
                        "refundAmount": refund_rupees,
                        "refundStatus": norm_status,
                    },
                )
                return

            refund_repository.mark_refunded(op["id"], refund_id)
            payment_repository.update(
                tx["id"],
                {
                    "refundId": refund_id,
                    "refundAmount": refund_rupees,
                    "refundStatus": norm_status,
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

