# server/database/repositories/booking_repository.py
from datetime import datetime, timezone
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
        cursor = get_db().execute("SELECT * FROM bookings WHERE UPPER(id) = UPPER(?)", (booking_id,))
        row = cursor.fetchone()
        return deserialize_booking(row) if row else None

    @staticmethod
    def find_by_qr_token_hash(token_hash: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM bookings WHERE qrTokenHash = ?", (token_hash,))
        row = cursor.fetchone()
        return deserialize_booking(row) if row else None

    @staticmethod
    def find_by_customer_id(customer_id: str) -> list[dict[str, Any]]:
        if not customer_id:
            return []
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
        from server.utils.helpers import generate_booking_id
        db = get_db()
        timeline = booking.get("timeline", [])
        timeline_json = json.dumps(timeline) if not isinstance(timeline, str) else timeline

        from server.database.connection import _txn_depth_var
        in_txn = _txn_depth_var.get() > 0

        for attempt in range(5):
            try:
                if in_txn:
                    db.execute("SAVEPOINT bk_insert_sp")
                db.execute("""
                    INSERT INTO bookings (
                      id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
                      customerPhone, vehicleNumber, vehicleType, slotBay, date, timeSlot, fuelType, fuelRate,
                      estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
                      paymentStatus, bookingStatus, qrPayload, qrTokenHash, expiresAt, createdAt,
                      actualAmount, actualLitres, refundAmount, completedAt, attendantName, timeline
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    booking["id"], booking["pumpId"], booking["pumpName"], booking["pumpBrand"],
                    booking["pumpAddress"], booking.get("customerId"), booking["customerName"],
                    booking["customerPhone"], booking["vehicleNumber"],
                    booking.get("vehicleType") or "four_wheeler",
                    booking.get("slotBay") or "Bay 1 (Express Car Bay)",
                    booking["date"],
                    booking["timeSlot"], booking["fuelType"], booking["fuelRate"],
                    booking["estimatedAmount"], booking["estimatedLitres"], booking["convenienceFee"],
                    booking["totalPaid"], booking.get("paymentMethod", "RAZORPAY"),
                    booking.get("paymentStatus", "AWAITING_PAYMENT"), booking.get("bookingStatus", "AWAITING_PAYMENT"),
                    booking.get("qrPayload", ""), booking.get("qrTokenHash"),
                    booking.get("expiresAt"), booking["createdAt"],
                    booking.get("actualAmount"), booking.get("actualLitres"),
                    booking.get("refundAmount"), booking.get("completedAt"),
                    booking.get("attendantName"), timeline_json
                ))
                if in_txn:
                    db.execute("RELEASE SAVEPOINT bk_insert_sp")
                db.commit()
                return booking
            except Exception as err:
                if in_txn:
                    try:
                        db.execute("ROLLBACK TO SAVEPOINT bk_insert_sp")
                    except Exception:
                        pass
                err_lower = str(err).lower()
                is_pk_collision = (
                    "bookings.id" in err_lower
                    or "bookings_pkey" in err_lower
                    or "primary key" in err_lower
                )
                if is_pk_collision and attempt < 4:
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
            for key in (
                "actualAmount", "actualLitres", "refundAmount", "completedAt",
                "attendantName", "paymentStatus", "paymentMethod", "razorpayOrderId",
                "qrPayload", "qrTokenHash", "qrRedeemedAt", "qrRedeemedBy",
                "expiresAt", "invoiceNumber",
            ):
                if key in additional and additional[key] is not None:
                    fields_to_update.append(f"{key} = ?")
                    values.append(additional[key])

        values.append(booking_id)
        sql = f"UPDATE bookings SET {', '.join(fields_to_update)} WHERE UPPER(id) = UPPER(?)"
        db = get_db()
        db.execute(sql, tuple(values))
        db.commit()
        return BookingRepository.find_by_id(booking_id)

    @staticmethod
    def find_expired_confirmed() -> list[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM bookings WHERE bookingStatus = 'CONFIRMED'")
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def find_expired_unpaid_holds(now_iso: str) -> list[dict[str, Any]]:
        cursor = get_db().execute(
            """
            SELECT * FROM bookings
            WHERE bookingStatus IN ('INITIATED', 'AWAITING_PAYMENT', 'HOLDING')
              AND expiresAt IS NOT NULL
              AND expiresAt <= ?
            """,
            (now_iso,),
        )
        return [deserialize_booking(row) for row in cursor.fetchall()]

    @staticmethod
    def find_duplicate_active(customer_id: str, pump_id: str, date_str: str, time_slot: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            """
            SELECT * FROM bookings
            WHERE customerId = ? AND pumpId = ? AND date = ? AND timeSlot = ?
              AND bookingStatus IN ('INITIATED', 'HOLDING', 'AWAITING_PAYMENT', 'CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING')
            LIMIT 1
            """,
            (customer_id, pump_id, date_str, time_slot),
        )
        row = cursor.fetchone()
        return deserialize_booking(row) if row else None

    @staticmethod
    def count_by_status() -> dict[str, int]:
        cursor = get_db().execute("SELECT bookingStatus, COUNT(*) as count FROM bookings GROUP BY bookingStatus")
        return {row["bookingStatus"]: row["count"] for row in cursor.fetchall()}

    @staticmethod
    def total_gmv() -> float:
        cursor = get_db().execute(
            """
            SELECT COALESCE(SUM(COALESCE(actualAmount, totalPaid)), 0) as total
            FROM bookings
            WHERE paymentStatus IN ('PAID', 'CAPTURED', 'PARTIAL_REFUNDED')
               OR bookingStatus IN ('CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING', 'COMPLETED')
            """
        )
        return float(cursor.fetchone()["total"])

    @staticmethod
    def paid_order_count() -> int:
        cursor = get_db().execute(
            """
            SELECT COUNT(*) as count
            FROM bookings
            WHERE paymentStatus IN ('PAID', 'CAPTURED', 'PARTIAL_REFUNDED')
               OR bookingStatus IN ('CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING', 'COMPLETED')
            """
        )
        return int(cursor.fetchone()["count"])

    @staticmethod
    def count() -> int:
        cursor = get_db().execute("SELECT COUNT(*) as count FROM bookings")
        return cursor.fetchone()["count"]


booking_repository = BookingRepository()
