# server/modules/bookings/booking_service.py
from datetime import datetime
from typing import Any, Optional
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.slot_repository import slot_repository
from server.utils.errors import NotFoundError, ConflictError, ValidationError
from server.utils.helpers import generate_booking_id, format_date_time
from server.events.event_bus import event_bus
from server.utils.logger import create_logger

log = create_logger("BookingService")


class BookingService:
    @staticmethod
    def list_bookings(customer_id: Optional[str] = None) -> list[dict[str, Any]]:
        if customer_id:
            return booking_repository.find_by_customer_id(customer_id)
        return booking_repository.find_all()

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

        pump_id = pump.get("id")

        # ─── Strict Optimistic Concurrency Slot Locking ─────────────
        slot = slot_repository.find_slot(pump_id, date_str, time_slot)
        if not slot:
            slot_repository.generate_slots(pump_id, date_str)
            slot = slot_repository.find_slot(pump_id, date_str, time_slot)

        if slot:
            locked = slot_repository.lock_slot(pump_id, date_str, time_slot, slot["version"])
            if not locked:
                raise ConflictError("This slot is no longer available. Please choose another time.")

        # ─── Fuel Price Snapshot & Verification ─────────────
        from server.database.repositories.fuel_price_repository import fuel_price_repository
        pump_prices = fuel_price_repository.get_prices_for_pump(pump_id)
        
        fuel_rate = None
        chosen_product_id = f"prod-{fuel_type}"
        price_source = "PUMP_VERIFIED"

        for p in pump_prices:
            cat = p.get("fuelCategory", "").lower()
            prod_id = p.get("fuelProductId", "")
            if fuel_type in cat or fuel_type in prod_id:
                fuel_rate = float(p["pricePerUnit"])
                chosen_product_id = p["fuelProductId"]
                price_source = p["source"]
                break

        # Fallback to pump.prices or reject if unavailable
        if fuel_rate is None:
            prices = pump.get("prices", {})
            if fuel_type in prices and float(prices[fuel_type]) > 0:
                fuel_rate = float(prices[fuel_type])
                price_source = "AREA_INDICATIVE"

        if fuel_rate is None or fuel_rate <= 0:
            raise ValidationError(f"Price unavailable for '{fuel_type}' at {pump.get('name', 'this station')}. FuelSlot requires a verified price to create an express reservation.")

        estimated_litres = round(float(estimated_amount) / fuel_rate, 2)
        convenience_fee = 15.0
        total_paid = float(estimated_amount) + convenience_fee
        date_time_str = format_date_time()
        booking_id = generate_booking_id()
        vehicle_number = (params.get("vehicleNumber") or "TN 09 BX 4589").upper()

        is_razorpay = (params.get("paymentMethod") or "").upper() == "RAZORPAY"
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
                "description": f"Prepaid Rs.{total_paid} via {params.get('paymentMethod', 'UPI')}",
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
            "customerId": params.get("customerId", "cust-current"),
            "customerName": params.get("customerName", "Mohan K."),
            "customerPhone": params.get("customerPhone", "+91 98765 43210"),
            "vehicleNumber": vehicle_number,
            "date": date_str,
            "timeSlot": time_slot,
            "fuelType": fuel_type,
            "fuelRate": fuel_rate,
            "estimatedAmount": float(estimated_amount),
            "estimatedLitres": estimated_litres,
            "convenienceFee": convenience_fee,
            "totalPaid": total_paid,
            "paymentMethod": params.get("paymentMethod", "UPI"),
            "paymentStatus": payment_status,
            "bookingStatus": booking_status,
            "qrPayload": f"FUELSLOT-PASS:{booking_id}:{pump_id}:{date_str}:{time_slot}:{vehicle_number}",
            "createdAt": date_time_str,
            "timeline": timeline,
        }

        saved = booking_repository.create(new_booking)

        # Capture price snapshot for auditability (after booking is persisted)
        fuel_price_repository.create_price_snapshot(
            booking_id=booking_id,
            fuel_product_id=chosen_product_id,
            price_per_unit=fuel_rate,
            currency="INR",
            source=price_source
        )

        event_bus.emit("booking.created", {"booking": saved, "pumpId": pump_id})
        log.info("Booking created", {"bookingId": booking_id, "pumpId": pump_id, "amount": total_paid})
        return saved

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

        if current_station_id and booking.get("pumpId") != current_station_id:
            return {
                "verified": False,
                "reason": "WRONG_STATION",
                "message": f"This pass is booked for {booking.get('pumpName')}, not this station.",
                "booking": booking
            }

        status = booking.get("bookingStatus")
        if status == "COMPLETED":
            return {"verified": False, "reason": "ALREADY_SERVED", "message": "This slot pass has already been fulfilled.", "booking": booking}

        if status in ("CANCELLED", "EXPIRED"):
            return {"verified": False, "reason": "INACTIVE", "message": f"This pass is marked as {status}.", "booking": booking}

        return {
            "verified": True,
            "reason": "VALID",
            "message": "Verified successfully. Proceed to express dispenser bay.",
            "booking": booking
        }

    @staticmethod
    def update_status(booking_id: str, status: str) -> dict[str, Any]:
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

        actual = float(actual_amount) if actual_amount else float(booking.get("estimatedAmount", 0))
        fuel_rate = float(booking.get("fuelRate") or 0.0)
        if fuel_rate <= 0:
            snapshot = fuel_price_repository.find_price_snapshot(booking_id)
            if snapshot and float(snapshot.get("pricePerUnit", 0)) > 0:
                fuel_rate = float(snapshot["pricePerUnit"])
            else:
                fuel_rate = 100.0  # Safe nonzero fallback for volume calculation
        actual_litres = round(actual / fuel_rate, 2)
        refund_amount = max(0.0, float(booking.get("estimatedAmount", 0)) - actual)
        completed_at = format_date_time()

        updated = booking_repository.update_status(booking_id, "COMPLETED", {
            "actualAmount": actual,
            "actualLitres": actual_litres,
            "refundAmount": refund_amount,
            "completedAt": completed_at,
            "attendantName": attendant_name or "Ramesh Babu (Attendant)",
            "paymentStatus": "REFUNDED" if refund_amount > 0 else "PAID"
        })

        event_bus.emit("booking.completed", {"booking": updated, "refundAmount": refund_amount})
        log.info("Fueling completed", {"bookingId": booking_id, "actual": actual, "refundAmount": refund_amount})
        return updated  # type: ignore

    @staticmethod
    def cancel_booking(booking_id: str) -> dict[str, Any]:
        booking = booking_repository.find_by_id(booking_id)
        if not booking:
            raise NotFoundError("Booking", booking_id)

        if booking.get("bookingStatus") == "COMPLETED":
            raise ConflictError("Cannot cancel a completed booking")

        updated = booking_repository.update_status(booking_id, "CANCELLED", {
            "paymentStatus": "REFUNDED",
            "refundAmount": booking.get("totalPaid")
        })

        slot_repository.release_slot(booking["pumpId"], booking["date"], booking["timeSlot"])
        event_bus.emit("booking.cancelled", {"booking": updated})
        log.info("Booking cancelled", {"bookingId": booking_id})
        return updated  # type: ignore


booking_service = BookingService()
