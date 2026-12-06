# server/database/repositories/payment_repository.py
import json
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso


def deserialize_payment(row: Any) -> dict[str, Any]:
    data = dict(row)
    if "metadata" in data and isinstance(data["metadata"], str):
        try:
            data["metadata"] = json.loads(data["metadata"])
        except Exception:
            pass
    if "webhookVerified" in data:
        data["webhookVerified"] = bool(data["webhookVerified"])
    return data


class PaymentRepository:
    @staticmethod
    def create(payment: dict[str, Any]) -> dict[str, Any]:
        db = get_db()
        metadata_val = payment.get("metadata")
        if metadata_val and not isinstance(metadata_val, str):
            metadata_val = json.dumps(metadata_val)

        now = now_utc_iso()
        db.execute("""
            INSERT INTO payment_transactions (
                id, bookingId, razorpayOrderId, razorpayPaymentId, razorpaySignature,
                amount, currency, status, method, refundId, refundAmount, refundStatus,
                errorCode, errorDescription, webhookVerified, metadata, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            payment["id"],
            payment["bookingId"],
            payment.get("razorpayOrderId"),
            payment.get("razorpayPaymentId"),
            payment.get("razorpaySignature"),
            payment["amount"],
            payment.get("currency", "INR"),
            payment.get("status", "CREATED"),
            payment.get("method"),
            payment.get("refundId"),
            payment.get("refundAmount"),
            payment.get("refundStatus"),
            payment.get("errorCode"),
            payment.get("errorDescription"),
            1 if payment.get("webhookVerified") else 0,
            metadata_val,
            now,
            now,
        ))
        db.commit()
        return PaymentRepository.find_by_id(payment["id"]) or payment

    @staticmethod
    def find_by_id(payment_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions WHERE id = ?", (payment_id,)
        )
        row = cursor.fetchone()
        return deserialize_payment(row) if row else None

    @staticmethod
    def find_by_order_id(order_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions WHERE razorpayOrderId = ? ORDER BY createdAt DESC LIMIT 1",
            (order_id,)
        )
        row = cursor.fetchone()
        return deserialize_payment(row) if row else None

    @staticmethod
    def find_by_booking_id(booking_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions WHERE bookingId = ? ORDER BY createdAt DESC LIMIT 1",
            (booking_id,)
        )
        row = cursor.fetchone()
        return deserialize_payment(row) if row else None

    @staticmethod
    def find_by_payment_id(payment_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions WHERE razorpayPaymentId = ?",
            (payment_id,)
        )
        row = cursor.fetchone()
        return deserialize_payment(row) if row else None

    @staticmethod
    def list_by_booking_id(booking_id: str) -> list[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions WHERE bookingId = ? ORDER BY createdAt DESC",
            (booking_id,)
        )
        return [deserialize_payment(row) for row in cursor.fetchall()]

    @staticmethod
    def update(payment_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
        if not updates:
            return PaymentRepository.find_by_id(payment_id)

        fields = []
        values = []
        for key, val in updates.items():
            if key in ("id", "createdAt"):
                continue
            if key == "metadata" and val is not None and not isinstance(val, str):
                val = json.dumps(val)
            elif key == "webhookVerified":
                val = 1 if val else 0
            fields.append(f"{key} = ?")
            values.append(val)

        fields.append("updatedAt = ?")
        values.append(now_utc_iso())
        values.append(payment_id)

        sql = f"UPDATE payment_transactions SET {', '.join(fields)} WHERE id = ?"
        db = get_db()
        db.execute(sql, tuple(values))
        db.commit()
        return PaymentRepository.find_by_id(payment_id)

    @staticmethod
    def update_by_order_id(order_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
        existing = PaymentRepository.find_by_order_id(order_id)
        if not existing:
            return None
        return PaymentRepository.update(existing["id"], updates)

    @staticmethod
    def list_all(limit: int = 200) -> list[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM payment_transactions ORDER BY createdAt DESC LIMIT ?", (limit,)
        )
        return [deserialize_payment(row) for row in cursor.fetchall()]

    @staticmethod
    def count_by_status() -> dict[str, int]:
        cursor = get_db().execute(
            "SELECT status, COUNT(*) as count FROM payment_transactions GROUP BY status"
        )
        return {row["status"]: row["count"] for row in cursor.fetchall()}


payment_repository = PaymentRepository()
