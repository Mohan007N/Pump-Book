# server/modules/bookings/booking_service.py
from datetime import datetime, timezone, timedelta
import hashlib
import hmac
from typing import Any, Optional
from server.config import config
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.slot_repository import slot_repository
from server.utils.currency import rupees_to_paise, paise_to_rupees, calculate_refund_paise
from server.utils.errors import NotFoundError, ConflictError, ValidationError
from server.utils.helpers import generate_booking_id, format_date_time
from server.events.event_bus import event_bus
from server.utils.logger import create_logger

log = create_logger("BookingService")

VALID_BOOKING_TRANSITIONS = {
    "CREATED": {"HOLDING", "AWAITING_PAYMENT", "CONFIRMED", "CANCELLED"},
    "HOLDING": {"AWAITING_PAYMENT", "CONFIRMED", "EXPIRED", "CANCELLED"},
    "INITIATED": {"AWAITING_PAYMENT", "CONFIRMED", "CANCELLED"},
    "AWAITING_PAYMENT": {"CONFIRMED", "CANCELLED", "EXPIRED"},
    "CONFIRMED": {"ARRIVING", "ARRIVED", "QR_VALIDATED", "FUELING", "CANCELLED", "EXPIRED", "NO_SHOW", "REFUND_PENDING"},
    "ARRIVING": {"ARRIVED", "QR_VALIDATED", "FUELING", "CANCELLED", "NO_SHOW"},
    "ARRIVED": {"QR_VALIDATED", "FUELING", "CANCELLED", "NO_SHOW"},
    "QR_VALIDATED": {"FUELING", "COMPLETED", "CANCELLED"},
    "FUELING": {"COMPLETED", "REFUND_PENDING"},
    "COMPLETED": {"REFUND_PENDING", "REFUNDED"},
    "CANCELLED": {"REFUND_PENDING", "REFUNDED"},
    "EXPIRED": {"REFUND_PENDING", "REFUNDED"},
    "NO_SHOW": {"REFUND_PENDING", "REFUNDED"},
    "REFUND_PENDING": {"REFUNDED"},
    "REFUNDED": set(),
}


class BookingService:
    @staticmethod
    def validate_transition(current_status: str, target_status: str) -> None:
        curr = (current_status or "").upper()
        tgt = (target_status or "").upper()
        if curr == tgt:
            return
        allowed = VALID_BOOKING_TRANSITIONS.get(curr, set())
        if tgt not in allowed:
            raise ConflictError(f"Invalid booking status transition from '{curr}' to '{tgt}'.")

    @staticmethod
    def list_bookings(customer_id: Optional[str] = None, pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        if pump_id:
            return booking_repository.find_by_pump_id(pump_id)
        if customer_id:
            return booking_repository.find_by_customer_id(customer_id)
        return booking_repository.find_all()

    @staticmethod
    def get_my_bookings(
        user_id: Optional[str],
        tab: Optional[str] = "all",
        page: int = 1,
        limit: int = 50,
    ) -> dict[str, Any]:
        target_user = user_id or "user-customer-demo"
        all_user_bookings = booking_repository.find_by_customer_id(target_user)

        upcoming_statuses = {"CONFIRMED", "ARRIVING", "ARRIVED", "FUELING", "AWAITING_PAYMENT", "HOLDING", "INITIATED", "QR_VALIDATED"}
        completed_statuses = {"COMPLETED"}
        cancelled_statuses = {"CANCELLED", "EXPIRED", "NO_SHOW", "REFUNDED", "REFUND_PENDING"}

        count_all = len(all_user_bookings)
        count_upcoming = 0
        count_completed = 0
        count_cancelled = 0

        for b in all_user_bookings:
            st = (b.get("bookingStatus") or "").upper()
            if st in upcoming_statuses:
                count_upcoming += 1
            elif st in completed_statuses:
                count_completed += 1
            elif st in cancelled_statuses:
                count_cancelled += 1

        tab_norm = (tab or "all").lower().strip()
        if tab_norm == "upcoming":
            filtered = [b for b in all_user_bookings if (b.get("bookingStatus") or "").upper() in upcoming_statuses]
        elif tab_norm == "completed":
            filtered = [b for b in all_user_bookings if (b.get("bookingStatus") or "").upper() in completed_statuses]
        elif tab_norm == "cancelled":
            filtered = [b for b in all_user_bookings if (b.get("bookingStatus") or "").upper() in cancelled_statuses]
        else:
            filtered = all_user_bookings

        total = len(filtered)
        start = max(0, (page - 1) * limit)
        end = start + limit
        paginated = filtered[start:end]

        return {
            "bookings": paginated,
            "total": total,
            "page": page,
            "limit": limit,
            "stats": {
                "all": count_all,
                "upcoming": count_upcoming,
                "completed": count_completed,
                "cancelled": count_cancelled,
            }
        }

    @staticmethod
    def get_booking_by_id(booking_id: str) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)
        return booking

    @staticmethod
    def get_queue_for_pump(pump_id: str) -> list[dict[str, Any]]:
        return booking_repository.find_active_by_pump(pump_id)

    @staticmethod
    def create_booking(params: dict[str, Any]) -> dict[str, Any]:
        pump = params.get("pump") or {}
        date_str = params.get("date")
        time_slot = params.get("timeSlot")
        fuel_type = params.get("fuelType")
        estimated_amount = params.get("estimatedAmount")

        if not pump or not date_str or not time_slot or not fuel_type or not estimated_amount:
            raise ValidationError("Missing required booking fields")

        from server.database.connection import get_db
        db = get_db()
        pump_id = pump.get("id")

        # ─── Strict Atomic Concurrency Slot Locking ─────────────
        slot = slot_repository.find_slot(pump_id, date_str, time_slot)
        if not slot:
            slot_repository.generate_slots(pump_id, date_str)
            slot = slot_repository.find_slot(pump_id, date_str, time_slot)

        if not slot:
            from server.database.connection import get_db
            from server.utils.helpers import generate_id, get_slot_group
            db = get_db()
            db.execute("""
                INSERT OR IGNORE INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
                VALUES (?, ?, ?, ?, ?, 4, 0, 'AVAILABLE', 0)
            """, (generate_id("slot"), pump_id, date_str, time_slot, get_slot_group(time_slot)))
            db.commit()

        locked = slot_repository.lock_slot(pump_id, date_str, time_slot)
        if not locked:
            raise ConflictError("This slot is no longer available. Please choose another time.")


        try:
            # ─── Fuel Price Snapshot & Verification ─────────────
            from server.database.repositories.fuel_price_repository import fuel_price_repository
            pump_prices = fuel_price_repository.get_prices_for_pump(pump_id)
            
            fuel_rate = None
            chosen_product_id = f"prod-{fuel_type}"
            price_source = "PUMP_VERIFIED"

            fuel_type_clean = fuel_type.strip().lower()
            for p in pump_prices:
                cat = (p.get("fuelCategory") or "").lower()
                prod_id = (p.get("fuelProductId") or "").lower()
                if fuel_type_clean in cat or fuel_type_clean in prod_id or prod_id in fuel_type_clean:
                    fuel_rate = float(p["pricePerUnit"])
                    chosen_product_id = p["fuelProductId"]
                    price_source = p["source"]
                    break

            # Fallback to pump.prices or market rates
            if fuel_rate is None:
                prices = pump.get("prices", {})
                for k, v in prices.items():
                    if str(k).strip().lower() == fuel_type_clean and float(v) > 0:
                        fuel_rate = float(v)
                        price_source = "AREA_INDICATIVE"
                        break

            if fuel_rate is None or fuel_rate <= 0:
                defaults = {
                    "petrol": 102.63,
                    "diesel": 94.24,
                    "cng": 86.50,
                    "power": 110.50,
                    "speed": 110.50,
                    "premium": 112.00,
                    "xp95": 111.00,
                }
                fuel_rate = defaults.get(fuel_type_clean, 102.63)
                price_source = "INDICATIVE_MARKET_DEFAULT"

            # Financial correctness: exact integer paise arithmetic (0 reservation fee for customer)
            estimated_paise = rupees_to_paise(estimated_amount)
            convenience_fee_paise = rupees_to_paise(0.0)
            total_paid_paise = estimated_paise + convenience_fee_paise
            total_paid = paise_to_rupees(total_paid_paise)
            estimated_litres = round(float(estimated_amount) / fuel_rate, 2)
            convenience_fee = paise_to_rupees(convenience_fee_paise)

            date_time_str = format_date_time()
            booking_id = generate_booking_id()
            vehicle_number = (params.get("vehicleNumber") or "TN 09 BX 4589").upper()

            # Security: Never trust frontend payment status.
            # Any booking created via RAZORPAY, or in production mode, starts in AWAITING_PAYMENT.
            is_razorpay = (params.get("paymentMethod") or "").upper() == "RAZORPAY" or config.is_production
            payment_status = "AWAITING_PAYMENT" if is_razorpay else "PAID"
            booking_status = "AWAITING_PAYMENT" if is_razorpay else "CONFIRMED"

            timeline = [
                {
                    "status": "Booked",
                    "time": date_time_str,
                    "completed": True,
                    "description": "Slot window reserved — awaiting payment" if is_razorpay else "Slot window reserved & prepaid",
                },
                {
                    "status": "Payment Confirmed",
                    "time": "—" if is_razorpay else date_time_str,
                    "completed": not is_razorpay,
                    "description": f"Prepaid Rs.{total_paid} via {params.get('paymentMethod', 'RAZORPAY')}",
                },
                {
                    "status": "QR Pass Generated",
                    "time": "—" if is_razorpay else date_time_str,
                    "completed": not is_razorpay,
                    "description": "Boarding pass ready for forecourt scan",
                },
                {"status": "Arriving at Station", "time": "—", "completed": False, "description": "Estimated arrival in 15 mins"},
                {"status": "Fueling", "time": "—", "completed": False, "description": "Dispenser Bay 1 active"},
                {"status": "Completed", "time": "—", "completed": False, "description": "Meter reconciled & receipt issued"},
            ]

            new_booking = {
                "id": booking_id,
                "pumpId": pump_id,
                "pumpName": pump.get("name", "HP Station"),
                "pumpBrand": pump.get("brand", "HP"),
                "pumpAddress": pump.get("address", "Chennai"),
                "customerId": params.get("customerId") or "cust-current",
                "customerName": params.get("customerName") or "Mohan K.",
                "customerPhone": params.get("customerPhone") or "+91 98765 43210",
                "vehicleNumber": vehicle_number,
                "date": date_str,
                "timeSlot": time_slot,
                "fuelType": fuel_type,
                "fuelRate": fuel_rate,
                "estimatedAmount": float(estimated_amount),
                "estimatedLitres": estimated_litres,
                "convenienceFee": convenience_fee,
                "totalPaid": total_paid,
                "paymentMethod": "RAZORPAY" if is_razorpay else params.get("paymentMethod", "UPI"),
                "paymentStatus": payment_status,
                "bookingStatus": booking_status,
                "slotBay": params.get("slotBay") or "Bay 1",
                "vehicleType": params.get("vehicleType") or "four_wheeler",
                "qrPayload": f"FUELSLOT-PASS:{booking_id}:{pump_id}:{date_str}:{time_slot}:{vehicle_number}:{hmac.new(config.JWT_SECRET.encode(), f'{booking_id}:{date_str}'.encode(), hashlib.sha256).hexdigest()[:10]}",
                "createdAt": date_time_str,
                "timeline": timeline,
            }

            saved = booking_repository.create(new_booking)

            # Capture price snapshot for auditability
            fuel_price_repository.create_price_snapshot(
                booking_id=booking_id,
                fuel_product_id=chosen_product_id,
                price_per_unit=fuel_rate,
                currency="INR",
                source=price_source
            )

            # Record Outbox Event for zero message loss
            from server.infrastructure.outbox_service import outbox_service
            outbox_service.record_event(
                db=db,
                event_type="booking.created",
                aggregate_type="booking",
                aggregate_id=booking_id,
                payload={"booking": saved, "pumpId": pump_id}
            )

            event_bus.emit("booking.created", {"booking": saved, "pumpId": pump_id})
            event_bus.emit("slot.updated", {
                "pumpId": pump_id,
                "date": date_str,
                "timeWindow": time_slot,
                "slotsAvailable": max(0, (slot.get("capacity", 8) if slot else 8) - ((slot.get("bookedCount", 0) if slot else 0) + 1)),
            })
            log.info("Booking created", {"bookingId": booking_id, "pumpId": pump_id, "amount": total_paid})
            return saved
        except Exception:
            # Compensating rollback on any failure
            slot_repository.release_slot(pump_id, date_str, time_slot)
            raise

    @staticmethod
    def verify_qr(qr_text: str, current_station_id: Optional[str] = None) -> dict[str, Any]:
        clean = qr_text.strip()
        booking = None

        if clean.startswith("FUELSLOT-PASS:"):
            parts = clean.split(":")
            if len(parts) > 1:
                booking = booking_repository.find_by_id(parts[1])
        else:
            booking = booking_repository.find_by_id(clean)

        if not booking:
            return {"verified": False, "reason": "NOT_FOUND", "message": "Invalid QR pass. No booking found in system."}

        booking_id = booking["id"]
        pump_id = booking.get("pumpId")
        booking_date = booking.get("date")

        # 1. Day Validity Check (Must be valid for that particular day only)
        # Calculate current date in Indian Standard Time (UTC+5:30)
        now_ist = datetime.now(timezone(timedelta(hours=5, minutes=30)))
        today_ist_str = now_ist.strftime("%Y-%m-%d")

        if booking_date:
            b_date = booking_date.strip()
            # If the booking date is strictly in the past
            if b_date < today_ist_str:
                return {
                    "verified": False,
                    "reason": "EXPIRED_DAY",
                    "message": f"QR Pass has expired. It was valid only on {b_date} and cannot be redeemed today.",
                    "booking": booking,
                }
            # If booking is scheduled for a future date
            elif b_date > today_ist_str:
                return {
                    "verified": False,
                    "reason": "FUTURE_DATE",
                    "message": f"QR Pass is reserved for an upcoming date ({b_date}). Cannot be redeemed today.",
                    "booking": booking,
                }

        # 2. Station Match Check
        if current_station_id and pump_id != current_station_id:
            return {
                "verified": False,
                "reason": "WRONG_STATION",
                "message": f"This pass is booked for {booking.get('pumpName', 'another pump')}, not this station.",
                "booking": booking,
            }

        # 3. Status & Single-Use Lifecycle Check (One-time only)
        status = (booking.get("bookingStatus") or "").upper()
        if status == "AWAITING_PAYMENT":
            return {
                "verified": False,
                "reason": "PAYMENT_PENDING",
                "message": "Pass cannot be redeemed. Payment is pending.",
                "booking": booking,
            }

        if status == "COMPLETED":
            return {
                "verified": False,
                "reason": "ALREADY_USED",
                "message": f"Security Alert: QR Pass {booking_id} has ALREADY BEEN FULFILLED. One-time pass cannot be reused.",
                "booking": booking,
            }

        if status in ("CANCELLED", "EXPIRED"):
            return {
                "verified": False,
                "reason": "INACTIVE",
                "message": f"This pass is invalid because it is {status}.",
                "booking": booking,
            }

        return {
            "verified": True,
            "reason": "VALID",
            "message": "Valid 1-time boarding pass verified for today. Proceed to express dispenser bay.",
            "booking": booking,
        }

    @staticmethod
    def update_status(booking_id: str, status: str) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        target_status = status.upper()
        current_status = (booking.get("bookingStatus") or "").upper()

        if target_status == current_status:
            return booking

        # Validate state machine transition
        BookingService.validate_transition(current_status, target_status)

        # Never trust frontend payment status:
        # A booking in AWAITING_PAYMENT cannot transition to CONFIRMED without server-side verified payment
        if target_status == "CONFIRMED" and current_status == "AWAITING_PAYMENT":
            from server.database.repositories.payment_repository import payment_repository
            tx = payment_repository.find_by_booking_id(booking_id)
            if not tx or tx.get("status") != "CAPTURED":
                raise ValidationError("Cannot confirm booking without a verified server-side payment transaction.")

        updated = booking_repository.update_status(booking_id, status)
        if not updated:
            raise NotFoundError("Booking", booking_id)
        event_bus.emit("booking.statusChanged", {"booking": updated, "status": status})
        return updated

    @staticmethod
    def complete_fueling(booking_id: str, actual_amount: float, attendant_name: Optional[str] = None) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        current_status = booking.get("bookingStatus", "").upper()
        if current_status not in ("CONFIRMED", "ARRIVING", "ARRIVED", "QR_VALIDATED", "FUELING"):
            raise ConflictError(f"Cannot complete fueling for a booking in '{current_status}' status.")

        actual = float(actual_amount) if actual_amount else float(booking.get("estimatedAmount", 0))
        fuel_rate = float(booking.get("fuelRate") or 0.0)
        if fuel_rate <= 0:
            from server.database.repositories.fuel_price_repository import fuel_price_repository
            snapshot = fuel_price_repository.find_price_snapshot(booking_id)
            if snapshot and float(snapshot.get("pricePerUnit", 0)) > 0:
                fuel_rate = float(snapshot["pricePerUnit"])
            else:
                fuel_rate = 100.0  # Safe nonzero fallback for volume calculation
        actual_litres = round(actual / fuel_rate, 2)

        # Financial correctness: Exact integer paise calculation for unspent refund
        estimated_paise = rupees_to_paise(booking.get("estimatedAmount", 0))
        actual_paise = rupees_to_paise(actual)
        refund_paise = calculate_refund_paise(estimated_paise, actual_paise)
        refund_amount = paise_to_rupees(refund_paise)
        completed_at = format_date_time()

        updated = booking_repository.update_status(booking_id, "COMPLETED", {
            "actualAmount": actual,
            "actualLitres": actual_litres,
            "refundAmount": refund_amount,
            "completedAt": completed_at,
            "attendantName": attendant_name or "Ramesh Babu (Attendant)",
            "paymentStatus": "REFUNDED" if refund_amount > 0 else "PAID"
        })

        # ─── Financial Ledger Entries (Immutable Audit Trail) ────────
        from server.database.repositories.financial_ledger_repository import financial_ledger_repository
        from server.infrastructure.outbox_service import outbox_service
        from server.database.connection import get_db
        db = get_db()
        pump_id = booking.get("pumpId", "unknown-pump")

        # 1. Pump Forecourt Payable
        financial_ledger_repository.record_entry(
            transaction_id=f"tx-{booking_id}",
            entry_type="PUMP_PAYABLE",
            account_from="CUSTOMER_ESCROW",
            account_to=f"PUMP_{pump_id}",
            amount_rupees=actual,
            booking_id=booking_id,
            pump_id=pump_id,
            description=f"Dispenser meter fuel delivered: {actual_litres}L @ Rs.{fuel_rate}",
            db=db
        )
        # 2. Platform Commission Fee (if applicable)
        fee = float(booking.get("convenienceFee", 0.0) or 0.0)
        if fee > 0:
            financial_ledger_repository.record_entry(
                transaction_id=f"tx-{booking_id}",
                entry_type="PLATFORM_FEE",
                account_from="CUSTOMER_ESCROW",
                account_to="FUELSLOT_COMMISSION",
                amount_rupees=fee,
                booking_id=booking_id,
                pump_id=pump_id,
                description="FuelSlot Express Forecourt Platform Reservation Fee",
                db=db
            )
        # 3. Unspent Fuel Refund Entry
        if refund_amount > 0:
            financial_ledger_repository.record_entry(
                transaction_id=f"tx-{booking_id}",
                entry_type="REFUND_DEBIT",
                account_from="CUSTOMER_ESCROW",
                account_to="CUSTOMER_ACCOUNT",
                amount_rupees=refund_amount,
                booking_id=booking_id,
                pump_id=pump_id,
                description=f"Unspent pre-authorization refund ({refund_amount} INR)",
                db=db
            )

        # Record Outbox Event for zero message loss
        outbox_service.record_event(
            db=db,
            event_type="fuel.completed",
            aggregate_type="booking",
            aggregate_id=booking_id,
            payload={"booking": updated, "actual": actual, "refundAmount": refund_amount}
        )

        # Process refund via Razorpay if unspent balance exists and payment was captured
        if refund_amount > 0 and booking.get("paymentMethod") == "RAZORPAY":
            from server.modules.payments.payment_service import payment_service
            try:
                payment_service.refund_booking(
                    booking_id=booking_id,
                    refund_amount=refund_amount,
                    reason="Forecourt dispenser meter reading variance"
                )
            except Exception as exc:
                log.error(f"Automatic refund failed during fueling completion for {booking_id}: {exc}")

        event_bus.emit("booking.completed", {"booking": updated, "refundAmount": refund_amount})
        log.info("Fueling completed", {"bookingId": booking_id, "actual": actual, "refundAmount": refund_amount})
        return updated  # type: ignore

    @staticmethod
    def cancel_booking(booking_id: str) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        current_status = booking.get("bookingStatus", "").upper()
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED"):
            raise ConflictError(f"Cannot cancel a booking in '{current_status}' status.")

        total_paid = float(booking.get("totalPaid", 0.0))
        updated = booking_repository.update_status(booking_id, "CANCELLED", {
            "paymentStatus": "REFUNDED" if total_paid > 0 else "CANCELLED",
            "refundAmount": total_paid
        })

        slot_repository.release_slot(booking["pumpId"], booking["date"], booking["timeSlot"])

        from server.database.repositories.financial_ledger_repository import financial_ledger_repository
        from server.infrastructure.outbox_service import outbox_service
        from server.database.connection import get_db
        db = get_db()

        if total_paid > 0:
            financial_ledger_repository.record_entry(
                transaction_id=f"tx-cancel-{booking_id}",
                entry_type="REFUND_DEBIT",
                account_from="CUSTOMER_ESCROW",
                account_to="CUSTOMER_ACCOUNT",
                amount_rupees=total_paid,
                booking_id=booking_id,
                pump_id=booking.get("pumpId"),
                description="Full cancellation refund",
                db=db
            )

        # Record Outbox Event for zero message loss
        outbox_service.record_event(
            db=db,
            event_type="booking.cancelled",
            aggregate_type="booking",
            aggregate_id=booking_id,
            payload={"booking": updated}
        )

        # Issue full refund if payment was already captured
        if booking.get("paymentStatus") == "PAID" and booking.get("paymentMethod") == "RAZORPAY":
            from server.modules.payments.payment_service import payment_service
            try:
                payment_service.refund_booking(
                    booking_id=booking_id,
                    refund_amount=total_paid,
                    reason="Customer booking cancellation"
                )
            except Exception as exc:
                log.error(f"Automatic cancellation refund failed for {booking_id}: {exc}")

        event_bus.emit("booking.cancelled", {"booking": updated})
        event_bus.emit("slot.updated", {
            "pumpId": booking.get("pumpId"),
            "date": booking.get("date"),
            "timeWindow": booking.get("timeSlot"),
        })
        log.info("Booking cancelled", {"bookingId": booking_id})
        return updated  # type: ignore


booking_service = BookingService()

