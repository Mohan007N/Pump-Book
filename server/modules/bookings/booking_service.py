# server/modules/bookings/booking_service.py
from datetime import datetime, timezone, timedelta
from typing import Any, Optional
from server.config import config
from server.database.connection import get_db, now_utc_iso
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.pump_repository import pump_repository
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
        if not user_id:
            return {
                "bookings": [],
                "total": 0,
                "page": page,
                "limit": limit,
                "stats": {"all": 0, "upcoming": 0, "completed": 0, "cancelled": 0},
            }
        all_user_bookings = booking_repository.find_by_customer_id(user_id)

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
        pump_input = params.get("pump") or {}
        pump_id = pump_input.get("id") or params.get("pumpId")
        date_str = (params.get("date") or "").strip()
        time_slot = (params.get("timeSlot") or "").strip()
        fuel_type = (params.get("fuelType") or "").strip()
        estimated_amount_raw = params.get("estimatedAmount")
        customer_id = params.get("customerId")

        if not pump_id or not date_str or not time_slot or not fuel_type or estimated_amount_raw is None:
            raise ValidationError("Missing required booking fields (station, date, slot, fuel type, amount)")

        try:
            estimated_amount = round(float(estimated_amount_raw), 2)
        except (TypeError, ValueError):
            raise ValidationError("Invalid fuel amount")

        if estimated_amount < 50.0 or estimated_amount > 100000.0:
            raise ValidationError("Booking amount must be between ₹50 and ₹1,00,000.")

        # 1. Authoritative Station & Approval Validation from DB (never trust frontend pump object)
        db_pump = pump_repository.find_by_id(pump_id)
        if not db_pump:
            raise NotFoundError("Petrol pump station", pump_id)

        if (db_pump.get("approvalStatus") or "").upper() != "APPROVED":
            raise ValidationError("This station is not approved for FuelSlot bookings.")

        if not db_pump.get("isOpen", True):
            raise ValidationError("This petrol station is currently closed.")

        # 1b. Authoritative Timezone-Aware Date, Operating Hours & Real-Time Cutoff Validation
        from server.utils.helpers import is_slot_bookable, normalize_date_iso
        pump_tz = db_pump.get("timezone") or config.DEFAULT_TIMEZONE
        try:
            date_str = normalize_date_iso(date_str)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

        bookable, reason = is_slot_bookable(
            slot_time=time_slot,
            slot_date=date_str,
            tz_name=pump_tz,
            open_hours=db_pump.get("openHours"),
            cutoff_minutes=config.BOOKING_CUTOFF_MINUTES,
        )
        if not bookable:
            raise ValidationError(reason or "Selected slot is not available for booking.")

        station_fuels = [str(f).strip().lower() for f in (db_pump.get("fuels") or [])]
        fuel_type_clean = fuel_type.lower()
        if station_fuels and not any(
            fuel_type_clean == sf or fuel_type_clean in sf or sf in fuel_type_clean
            for sf in station_fuels
        ):
            raise ValidationError(f"Fuel type '{fuel_type}' is not dispensed at {db_pump['name']}.")

        # 2. Prevent duplicate active booking by same customer for same pump/date/window
        if customer_id:
            dup = booking_repository.find_duplicate_active(str(customer_id), pump_id, date_str, time_slot)
            if dup:
                raise ConflictError(
                    f"You already have an active reservation ({dup['id']}) for {db_pump['name']} at {time_slot} on {date_str}."
                )

        # 3. Authoritative Station-Specific Fuel Price Lookup (never trust frontend price or fabricate)
        from server.database.repositories.fuel_price_repository import fuel_price_repository
        pump_prices = fuel_price_repository.get_prices_for_pump(pump_id)

        fuel_rate: Optional[float] = None
        chosen_product_id = f"prod-{fuel_type_clean}"
        price_source = "PUMP_VERIFIED"

        for p in pump_prices:
            cat = (p.get("fuelCategory") or "").lower()
            prod_id = (p.get("fuelProductId") or "").lower()
            prod_name = (p.get("productName") or "").lower()
            if (
                fuel_type_clean == cat
                or fuel_type_clean in cat
                or fuel_type_clean in prod_id
                or prod_id in fuel_type_clean
                or fuel_type_clean in prod_name
            ):
                fuel_rate = float(p["pricePerUnit"])
                chosen_product_id = p["fuelProductId"]
                price_source = p["source"]
                break

        if fuel_rate is None:
            authoritative_prices = db_pump.get("prices") or {}
            for k, v in authoritative_prices.items():
                if str(k).strip().lower() == fuel_type_clean and float(v) > 0:
                    fuel_rate = float(v)
                    price_source = "PUMP_VERIFIED"
                    break

        if fuel_rate is None or fuel_rate <= 0:
            raise ValidationError(
                f"Authoritative live price for '{fuel_type}' is not available at {db_pump['name']}. "
                "Please ask the station owner to update fuel prices."
            )

        # 4. Strict Atomic Transaction & Concurrency Slot Locking
        from server.database.connection import transaction

        slot_capacity = int(db_pump.get("slotCapacity") or 4)
        saved: Optional[dict[str, Any]] = None
        remaining_slots = 0

        try:
            with transaction(immediate=True) as db:
                slot = slot_repository.find_slot(pump_id, date_str, time_slot)
                if not slot:
                    slot_repository.generate_slots(pump_id, date_str, capacity=slot_capacity)
                    slot = slot_repository.find_slot(pump_id, date_str, time_slot)

                if not slot:
                    from server.utils.helpers import generate_id, get_slot_group
                    db.execute("""
                        INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
                        VALUES (?, ?, ?, ?, ?, ?, 0, 'AVAILABLE', 0)
                        ON CONFLICT(pumpId, date, timeWindow) DO NOTHING
                    """, (generate_id("slot"), pump_id, date_str, time_slot, get_slot_group(time_slot), slot_capacity))
                    slot = slot_repository.find_slot(pump_id, date_str, time_slot)

                locked = slot_repository.lock_slot(pump_id, date_str, time_slot)
                if not locked:
                    raise ConflictError("This slot is no longer available. Please choose another time.")

                # Server-side authoritative financial calculation in integer paise
                estimated_paise = rupees_to_paise(estimated_amount)
                convenience_fee_paise = rupees_to_paise(float(getattr(config, "BOOKING_FEE_RUPEES", 0.0) or 0.0))
                total_paid_paise = estimated_paise + convenience_fee_paise
                total_paid = paise_to_rupees(total_paid_paise)
                estimated_litres = round(estimated_amount / fuel_rate, 2)
                convenience_fee = paise_to_rupees(convenience_fee_paise)

                date_time_str = format_date_time()
                booking_id = generate_booking_id()
                vehicle_number = (params.get("vehicleNumber") or "").strip().upper() or "UNSPECIFIED"

                # Unpaid reservations expire after 15 minutes unless confirmed via Razorpay webhook/verification
                is_razorpay = (params.get("paymentMethod") or "RAZORPAY").upper() == "RAZORPAY" or config.is_production or not config.is_testing
                payment_status = "AWAITING_PAYMENT" if is_razorpay else "PAID"
                booking_status = "AWAITING_PAYMENT" if is_razorpay else "CONFIRMED"
                expires_at = (datetime.now(timezone.utc) + timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%SZ") if is_razorpay else None

                vehicle_type = (params.get("vehicleType") or "four_wheeler").strip() or "four_wheeler"
                bay_by_vehicle = {
                    "two_wheeler": "Bay 2W-1 (Rapid Bike Lane)",
                    "four_wheeler": "Bay 1 (Express Car Bay)",
                    "auto_gas": "Bay G-1 (CNG Auto Dispenser)",
                    "lorry_heavy": "Bay H-1 (Commercial Heavy Lane)",
                }
                resolved_bay = (params.get("slotBay") or "").strip() or bay_by_vehicle.get(vehicle_type, "Bay 1 (Express Car Bay)")

                timeline = [
                    {
                        "status": "Booked",
                        "time": date_time_str,
                        "completed": True,
                        "description": "Slot hold created — awaiting payment" if is_razorpay else "Slot window reserved & prepaid",
                    },
                    {
                        "status": "Payment Confirmed",
                        "time": "—" if is_razorpay else date_time_str,
                        "completed": not is_razorpay,
                        "description": f"Amount ₹{total_paid:.2f} via {params.get('paymentMethod', 'RAZORPAY')}",
                    },
                    {
                        "status": "QR Pass Generated",
                        "time": "—" if is_razorpay else date_time_str,
                        "completed": not is_razorpay,
                        "description": "Issued upon payment confirmation" if is_razorpay else "Single-use cryptographic pass issued",
                    },
                    {"status": "Arriving at Station", "time": "—", "completed": False, "description": "Proceed to forecourt during window"},
                    {"status": "Fueling", "time": "—", "completed": False, "description": "Dispenser fueling in progress"},
                    {"status": "Completed", "time": "—", "completed": False, "description": "Meter reconciled & invoice issued"},
                ]

                new_booking = {
                    "id": booking_id,
                    "pumpId": pump_id,
                    "pumpName": db_pump["name"],
                    "pumpBrand": db_pump.get("brand", ""),
                    "pumpAddress": db_pump.get("address", ""),
                    "customerId": customer_id,
                    "customerName": (params.get("customerName") or "").strip() or "Customer",
                    "customerPhone": (params.get("customerPhone") or "").strip() or "",
                    "vehicleNumber": vehicle_number,
                    "date": date_str,
                    "timeSlot": time_slot,
                    "fuelType": fuel_type,
                    "fuelRate": fuel_rate,
                    "estimatedAmount": estimated_amount,
                    "estimatedLitres": estimated_litres,
                    "convenienceFee": convenience_fee,
                    "totalPaid": total_paid,
                    "paymentMethod": "RAZORPAY" if is_razorpay else params.get("paymentMethod", "UPI"),
                    "paymentStatus": payment_status,
                    "bookingStatus": booking_status,
                    "slotBay": resolved_bay,
                    "vehicleType": vehicle_type,
                    "qrPayload": "",
                    "expiresAt": expires_at,
                    "createdAt": date_time_str,
                    "timeline": timeline,
                }

                if not is_razorpay:
                    qr_payload, qr_hash = BookingService.issue_opaque_qr_token()
                    new_booking["qrPayload"] = qr_payload
                    new_booking["qrTokenHash"] = qr_hash

                saved = booking_repository.create(new_booking)

                # Capture immutable price snapshot for auditability
                fuel_price_repository.create_price_snapshot(
                    booking_id=booking_id,
                    fuel_product_id=chosen_product_id,
                    price_per_unit=fuel_rate,
                    currency="INR",
                    source=price_source,
                )

                from server.infrastructure.outbox_service import outbox_service
                outbox_service.record_event(
                    db=db,
                    event_type="booking.created",
                    aggregate_type="booking",
                    aggregate_id=booking_id,
                    payload={"booking": saved, "pumpId": pump_id},
                )
                remaining_slots = max(
                    0,
                    (slot.get("capacity", slot_capacity) if slot else slot_capacity)
                    - ((slot.get("bookedCount", 0) if slot else 0) + 1),
                )
        except Exception as exc:
            err_lower = str(exc).lower()
            if "idx_bookings_unique_active_customer_slot" in err_lower or "unique constraint" in err_lower or "duplicate key" in err_lower:
                raise ConflictError(
                    f"You already have an active reservation for {db_pump['name']} at {time_slot} on {date_str}."
                ) from exc
            raise

        event_bus.emit("booking.created", {"booking": saved, "pumpId": pump_id})
        event_bus.emit("slot.updated", {
            "pumpId": pump_id,
            "date": date_str,
            "timeWindow": time_slot,
            "slotsAvailable": remaining_slots,
        })
        log.info("Booking created", {"bookingId": saved["id"], "pumpId": pump_id, "amount": saved["totalPaid"]})
        return saved

    @staticmethod
    def issue_opaque_qr_token() -> tuple[str, str]:
        """Generates a cryptographically random single-use token and its SHA-256 hash."""
        import hashlib
        import secrets
        token = f"FSP_{secrets.token_urlsafe(32)}"
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        return token, token_hash

    @staticmethod
    def verify_qr(
        qr_text: str,
        current_station_id: Optional[str] = None,
        verifier_user: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        import hashlib
        from server.utils.helpers import is_slot_expired

        clean = (qr_text or "").strip()
        if not clean:
            return {"verified": False, "reason": "NOT_FOUND", "message": "QR pass code is required."}

        booking = None
        if clean.startswith("FSP_"):
            token_hash = hashlib.sha256(clean.encode("utf-8")).hexdigest()
            booking = booking_repository.find_by_qr_token_hash(token_hash)
        elif clean.startswith("FUELSLOT-PASS:"):
            parts = clean.split(":")
            if len(parts) > 1:
                candidate = booking_repository.find_by_id(parts[1])
                # Reject spoofed legacy format if booking expects an opaque cryptographic token
                if candidate and not candidate.get("qrTokenHash"):
                    booking = candidate
        else:
            candidate = booking_repository.find_by_id(clean)
            if candidate and not candidate.get("qrTokenHash"):
                booking = candidate

        if not booking:
            return {"verified": False, "reason": "NOT_FOUND", "message": "Invalid QR pass. Token not recognized."}

        booking_id = booking["id"]
        pump_id = booking.get("pumpId")
        booking_date = booking.get("date")

        # 1. Payment Confirmation Check
        if (booking.get("paymentStatus") or "").upper() != "PAID":
            return {
                "verified": False,
                "reason": "PAYMENT_PENDING",
                "message": "QR Pass cannot be redeemed because payment is not confirmed.",
                "booking": booking,
            }

        # 2. Attendant & Station Authorization Check
        if verifier_user:
            from server.middleware.authorization import get_owner_pump_ids
            role = (verifier_user.get("role") or "").lower()
            assigned_pump = verifier_user.get("pumpId")
            if role == "attendant" and assigned_pump != pump_id:
                return {
                    "verified": False,
                    "reason": "UNAUTHORIZED_ATTENDANT",
                    "message": "You are not authorized to redeem passes for this petrol station.",
                    "booking": booking,
                }
            if role == "owner" and pump_id not in get_owner_pump_ids(verifier_user):
                return {
                    "verified": False,
                    "reason": "UNAUTHORIZED_ATTENDANT",
                    "message": "You are not authorized to redeem passes for this petrol station.",
                    "booking": booking,
                }
        if current_station_id and pump_id != current_station_id:
            return {
                "verified": False,
                "reason": "WRONG_STATION",
                "message": f"This pass is booked for {booking.get('pumpName', 'another pump')}, not this station.",
                "booking": booking,
            }

        # 3. Single-Use Status & Lifecycle Check
        status = (booking.get("bookingStatus") or "").upper()
        if booking.get("qrRedeemedAt") or status in ("QR_VALIDATED", "FUELING", "COMPLETED"):
            return {
                "verified": False,
                "reason": "ALREADY_USED",
                "message": f"Security Alert: QR Pass {booking_id} has ALREADY BEEN REDEEMED. One-time pass cannot be reused.",
                "booking": booking,
            }

        if status in ("CANCELLED", "EXPIRED", "REFUNDED", "REFUND_PENDING", "NO_SHOW"):
            return {
                "verified": False,
                "reason": "INACTIVE",
                "message": f"This pass is invalid because booking status is {status}.",
                "booking": booking,
            }

        if status not in ("CONFIRMED", "ARRIVING", "ARRIVED"):
            return {
                "verified": False,
                "reason": "INVALID_STATE",
                "message": f"Booking is in '{status}' status and cannot be redeemed.",
                "booking": booking,
            }

        # 4. Station-Timezone Day & Time-Window Validity Check
        from server.utils.helpers import today_iso
        pump_row = pump_repository.find_by_id(pump_id) if pump_id else None
        pump_tz = (pump_row or {}).get("timezone") or config.DEFAULT_TIMEZONE
        today_local_str = today_iso(pump_tz)

        if booking_date:
            b_date = booking_date.strip()
            if b_date < today_local_str:
                return {
                    "verified": False,
                    "reason": "EXPIRED_DAY",
                    "message": f"QR Pass has expired. Valid only on {b_date}.",
                    "booking": booking,
                }
            elif b_date > today_local_str:
                return {
                    "verified": False,
                    "reason": "FUTURE_DATE",
                    "message": f"QR Pass is reserved for {b_date} and cannot be redeemed today.",
                    "booking": booking,
                }
            elif is_slot_expired(booking.get("timeSlot", ""), b_date, tz_name=pump_tz):
                return {
                    "verified": False,
                    "reason": "EXPIRED_WINDOW",
                    "message": f"Slot time window ({booking.get('timeSlot')}) has expired.",
                    "booking": booking,
                }

        # 5. Atomic Single-Use Redemption Lock
        redeemed_at = now_utc_iso()
        redeemed_by = (verifier_user or {}).get("userId") or (verifier_user or {}).get("name") or "attendant"
        db = get_db()
        cur = db.execute(
            """
            UPDATE bookings
            SET qrRedeemedAt = ?, qrRedeemedBy = ?, bookingStatus = 'QR_VALIDATED'
            WHERE UPPER(id) = UPPER(?)
              AND qrRedeemedAt IS NULL
              AND bookingStatus IN ('CONFIRMED', 'ARRIVING', 'ARRIVED')
              AND paymentStatus = 'PAID'
            """,
            (redeemed_at, str(redeemed_by), booking_id),
        )
        db.commit()

        if cur.rowcount == 0:
            latest = booking_repository.find_by_id(booking_id) or booking
            return {
                "verified": False,
                "reason": "ALREADY_USED",
                "message": f"Security Alert: QR Pass {booking_id} was already redeemed.",
                "booking": latest,
            }

        updated_booking = booking_repository.update_status(booking_id, "QR_VALIDATED") or booking_repository.find_by_id(booking_id)
        log.info("QR Pass atomically redeemed", {"bookingId": booking_id, "pumpId": pump_id, "redeemedBy": redeemed_by})

        return {
            "verified": True,
            "reason": "VALID",
            "message": "Valid 1-time boarding pass redeemed. Proceed to express dispenser bay.",
            "booking": updated_booking,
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

        if (booking.get("paymentStatus") or "").upper() != "PAID":
            raise ConflictError("Cannot complete fueling before payment is confirmed.")

        try:
            actual = round(float(actual_amount), 2)
        except (TypeError, ValueError):
            raise ValidationError("Invalid actual dispensed amount.")

        if actual <= 0:
            raise ValidationError("Actual fueled amount must be greater than zero.")

        estimated_amt = float(booking.get("estimatedAmount") or 0)
        if estimated_amt > 0 and actual > estimated_amt * 1.5:
            raise ValidationError(f"Actual fueled amount (Rs.{actual}) exceeds 150% of authorized limit (Rs.{estimated_amt}).")

        fuel_rate = float(booking.get("fuelRate") or 0.0)
        if fuel_rate <= 0:
            from server.database.repositories.fuel_price_repository import fuel_price_repository
            snapshot = fuel_price_repository.get_snapshot_for_booking(booking_id)
            if snapshot and float(snapshot.get("pricePerUnit", 0)) > 0:
                fuel_rate = float(snapshot["pricePerUnit"])
            else:
                raise ValidationError("Authoritative fuel price snapshot missing for volume calculation.")
        actual_litres = round(actual / fuel_rate, 2)

        # Financial correctness: Exact integer paise calculation for unspent refund
        estimated_paise = rupees_to_paise(estimated_amt)
        actual_paise = rupees_to_paise(actual)
        refund_paise = calculate_refund_paise(estimated_paise, actual_paise)
        refund_amount = paise_to_rupees(refund_paise)
        completed_at = format_date_time()
        invoice_number = f"INV-{booking_id}"

        # Mark REFUND_PENDING initially for Razorpay refunds so REFUNDED is set only after gateway confirmation
        is_razorpay_refund = refund_amount > 0 and booking.get("paymentMethod") == "RAZORPAY"
        initial_payment_status = "REFUND_PENDING" if is_razorpay_refund else ("REFUNDED" if refund_amount > 0 else "PAID")

        from server.database.repositories.financial_ledger_repository import financial_ledger_repository
        from server.infrastructure.outbox_service import outbox_service
        from server.database.connection import transaction

        with transaction(immediate=True) as db:
            updated = booking_repository.update_status(booking_id, "COMPLETED", {
                "actualAmount": actual,
                "actualLitres": actual_litres,
                "refundAmount": refund_amount,
                "completedAt": completed_at,
                "attendantName": attendant_name or "Forecourt Attendant",
                "invoiceNumber": invoice_number,
                "paymentStatus": initial_payment_status,
            })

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

        # Process refund via Razorpay OUTSIDE transaction; updates paymentStatus -> REFUNDED only upon confirmation
        if is_razorpay_refund:
            from server.modules.payments.payment_service import payment_service
            try:
                payment_service.refund_booking(
                    booking_id=booking_id,
                    refund_amount=refund_amount,
                    reason="Forecourt dispenser meter reading variance"
                )
                updated = booking_repository.find_by_id(booking_id) or updated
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
        if current_status in ("COMPLETED", "CANCELLED", "EXPIRED", "REFUNDED"):
            raise ConflictError(f"Cannot cancel a booking in '{current_status}' status.")

        was_paid = (booking.get("paymentStatus") or "").upper() == "PAID"
        total_paid = float(booking.get("totalPaid", 0.0)) if was_paid else 0.0
        is_razorpay_refund = was_paid and total_paid > 0 and booking.get("paymentMethod") == "RAZORPAY"

        from server.database.repositories.financial_ledger_repository import financial_ledger_repository
        from server.infrastructure.outbox_service import outbox_service
        from server.database.connection import transaction

        with transaction(immediate=True) as db:
            updated = booking_repository.update_status(booking_id, "CANCELLED", {
                "paymentStatus": "REFUND_PENDING" if is_razorpay_refund else ("REFUNDED" if was_paid and total_paid > 0 else "CANCELLED"),
                "refundAmount": total_paid
            })

            slot_repository.release_slot(booking["pumpId"], booking["date"], booking["timeSlot"])

            if was_paid and total_paid > 0:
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

        # Issue full refund outside DB transaction; transitions paymentStatus -> REFUNDED only on confirmation
        if is_razorpay_refund:
            from server.modules.payments.payment_service import payment_service
            try:
                payment_service.refund_booking(
                    booking_id=booking_id,
                    refund_amount=total_paid,
                    reason="Customer booking cancellation"
                )
                updated = booking_repository.find_by_id(booking_id) or updated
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

