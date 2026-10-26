# server/database/repositories/booking_repository.py
from datetime import datetime
import json
from typing import Any, Optional
from server.database.connection import get_db


def deserialize_booking(row: Any) -> dict[str, Any]:
    data = dict(row)
    timeline = data.get("timeline")
    data["timeline"] = json.loads(timeline) if isinstance(timeline, str) else (timeline or [])
    return data


class BookingRepository:
    @staticmethod
    def find_all() -> list[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM bookings ORDER BY createdAt DESC")
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_id(booking_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM bookings WHERE id = ? COLLATE NOCASE", (booking_id,))
        row = cursor.fetchone()
        return deserialize_booking(row) if row else None

    @staticmethod
    def find_by_customer_id(customer_id: str) -> list[dict[str, Any]]:
        if customer_id in ("user-customer-demo", "cust-current", "cust-101"):
            cursor = get_db().execute(
                "SELECT * FROM bookings WHERE customerId IN (?, 'user-customer-demo', 'cust-current', 'cust-101') ORDER BY createdAt DESC",
                (customer_id,)
            )
        else:
            cursor = get_db().execute(
                "SELECT * FROM bookings WHERE customerId = ? ORDER BY createdAt DESC",
                (customer_id,)
            )
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_pump_id(pump_id: str) -> list[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM bookings WHERE pumpId = ? ORDER BY createdAt DESC",
            (pump_id,)
        )
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def find_active_by_pump(pump_id: str) -> list[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM bookings WHERE pumpId = ? AND bookingStatus IN ('CONFIRMED', 'ARRIVING', 'FUELING') ORDER BY date ASC, timeSlot ASC",
            (pump_id,)
        )
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def create(booking: dict[str, Any]) -> dict[str, Any]:
        import sqlite3
        from server.utils.helpers import generate_booking_id
        db = get_db()
        timeline = booking.get("timeline", [])
        timeline_json = json.dumps(timeline) if not isinstance(timeline, str) else timeline

        for attempt in range(5):
            try:
                db.execute("""
                    INSERT INTO bookings (
                      id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
                      customerPhone, vehicleNumber, date, timeSlot, fuelType, fuelRate,
                      estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
                      paymentStatus, bookingStatus, qrPayload, createdAt, actualAmount, actualLitres,
                      refundAmount, completedAt, attendantName, timeline
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    booking["id"], booking["pumpId"], booking["pumpName"], booking["pumpBrand"],
                    booking["pumpAddress"], booking.get("customerId"), booking["customerName"],
                    booking["customerPhone"], booking["vehicleNumber"], booking["date"],
                    booking["timeSlot"], booking["fuelType"], booking["fuelRate"],
                    booking["estimatedAmount"], booking["estimatedLitres"], booking["convenienceFee"],
                    booking["totalPaid"], booking.get("paymentMethod", "UPI"),
                    booking.get("paymentStatus", "PAID"), booking.get("bookingStatus", "CONFIRMED"),
                    booking["qrPayload"], booking["createdAt"],
                    booking.get("actualAmount"), booking.get("actualLitres"),
                    booking.get("refundAmount"), booking.get("completedAt"),
                    booking.get("attendantName"), timeline_json
                ))
                db.commit()
                return booking
            except sqlite3.IntegrityError as err:
                if "bookings.id" in str(err) and attempt < 4:
                    new_id = generate_booking_id()
                    booking["id"] = new_id
                    continue
                raise
        return booking


    @staticmethod
    def update_status(booking_id: str, status: str, additional: Optional[dict[str, Any]] = None) -> Optional[dict[str, Any]]:
        existing = BookingRepository.find_by_id(booking_id)
        if not existing:
            return None

        normalized_status = status.upper()
        time_now = datetime.now().strftime("%I:%M %p")

        updated_timeline = []
        for t in existing.get("timeline", []):
            t_status = (t.get("status") or "").upper()
            matches = (
                t_status == normalized_status
                or (normalized_status == "CONFIRMED" and ("PAYMENT" in t_status or "PASS" in t_status or "QR" in t_status or "CONFIRM" in t_status))
                or (normalized_status == "ARRIVING" and ("ARRIV" in t_status or "AWAITING" in t_status))
                or (normalized_status == "FUELING" and "FUEL" in t_status)
                or (normalized_status == "COMPLETED" and "COMPLET" in t_status)
                or (normalized_status == "CANCELLED" and "CANCEL" in t_status)
                or (normalized_status == "EXPIRED" and "EXPIRE" in t_status)
            )
            if matches:
                step = dict(t)
                step["completed"] = True
                if step.get("time") == "—" or not step.get("time"):
                    step["time"] = time_now
                updated_timeline.append(step)
            else:
                updated_timeline.append(t)

        fields_to_update = ["bookingStatus = ?", "timeline = ?"]
        values: list[Any] = [status, json.dumps(updated_timeline)]

        if additional:
            for key in ("actualAmount", "actualLitres", "refundAmount", "completedAt", "attendantName", "paymentStatus", "paymentMethod", "razorpayOrderId"):
                if key in additional and additional[key] is not None:
                    fields_to_update.append(f"{key} = ?")
                    values.append(additional[key])

        values.append(booking_id)
        sql = f"UPDATE bookings SET {', '.join(fields_to_update)} WHERE id = ? COLLATE NOCASE"
        db = get_db()
        db.execute(sql, tuple(values))
        db.commit()
        return BookingRepository.find_by_id(booking_id)

    @staticmethod
    def find_expired_confirmed() -> list[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM bookings WHERE bookingStatus = 'CONFIRMED'")
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def count_by_status() -> dict[str, int]:
        cursor = get_db().execute("SELECT bookingStatus, COUNT(*) as count FROM bookings GROUP BY bookingStatus")
        return {row["bookingStatus"]: row["count"] for row in cursor.fetchall()}

    @staticmethod
    def total_gmv() -> float:
        cursor = get_db().execute("SELECT COALESCE(SUM(totalPaid), 0) as total FROM bookings")
        return float(cursor.fetchone()["total"])

    @staticmethod
    def count() -> int:
        cursor = get_db().execute("SELECT COUNT(*) as count FROM bookings")
        return cursor.fetchone()["count"]


booking_repository = BookingRepository()
