# server/database/repositories/refund_repository.py
# Durable refund operation tracking with database-level locking & state validation
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso, row_lock_clause

VALID_REFUND_STATES = {
    "REFUND_PENDING",
    "REFUND_PROCESSING",
    "REFUNDED",
    "REFUND_FAILED",
}


class RefundRepository:
    @staticmethod
    def create(op: dict[str, Any]) -> dict[str, Any]:
        status = (op.get("status") or "REFUND_PENDING").upper()
        if status not in VALID_REFUND_STATES:
            raise ValueError(f"Invalid refund operation status: {status}")

        now = now_utc_iso()
        db = get_db()
        db.execute(
            """
            INSERT INTO refund_operations (
                id, idempotencyKey, bookingId, paymentTransactionId, razorpayPaymentId,
                gatewayRefundId, amount, amountPaise, currency, status, reason,
                errorCode, errorMessage, attempts, createdAt, updatedAt, processedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                op["id"],
                op["idempotencyKey"],
                op["bookingId"],
                op.get("paymentTransactionId"),
                op.get("razorpayPaymentId"),
                op.get("gatewayRefundId"),
                float(op["amount"]),
                int(op["amountPaise"]),
                op.get("currency", "INR"),
                status,
                op.get("reason") or "",
                op.get("errorCode"),
                op.get("errorMessage"),
                int(op.get("attempts") or 0),
                now,
                now,
                op.get("processedAt"),
            ),
        )
        db.commit()
        return RefundRepository.find_by_id(op["id"]) or {**op, "status": status, "createdAt": now, "updatedAt": now}

    @staticmethod
    def find_by_id(op_id: str) -> Optional[dict[str, Any]]:
        row = get_db().execute("SELECT * FROM refund_operations WHERE id = ?", (op_id,)).fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_by_idempotency_key(idempotency_key: str) -> Optional[dict[str, Any]]:
        row = get_db().execute(
            "SELECT * FROM refund_operations WHERE idempotencyKey = ?",
            (idempotency_key,),
        ).fetchone()
        return dict(row) if row else None

    @staticmethod
    def find_for_booking(booking_id: str, lock: bool = False) -> list[dict[str, Any]]:
        sql = "SELECT * FROM refund_operations WHERE bookingId = ? ORDER BY createdAt DESC"
        if lock:
            sql += row_lock_clause()
        rows = get_db().execute(sql, (booking_id,)).fetchall()
        return [dict(r) for r in rows]

    @staticmethod
    def find_active_or_completed(booking_id: str, lock: bool = False) -> Optional[dict[str, Any]]:
        sql = """
            SELECT * FROM refund_operations
            WHERE bookingId = ?
              AND status IN ('REFUND_PENDING', 'REFUND_PROCESSING', 'REFUNDED')
            ORDER BY createdAt DESC LIMIT 1
        """
        if lock:
            sql += row_lock_clause()
        row = get_db().execute(sql, (booking_id,)).fetchone()
        return dict(row) if row else None

    @staticmethod
    def mark_processing(op_id: str) -> Optional[dict[str, Any]]:
        now = now_utc_iso()
        db = get_db()
        db.execute(
            """
            UPDATE refund_operations
            SET status = 'REFUND_PROCESSING', attempts = attempts + 1, updatedAt = ?
            WHERE id = ?
            """,
            (now, op_id),
        )
        db.commit()
        return RefundRepository.find_by_id(op_id)

    @staticmethod
    def update_gateway_reference(op_id: str, gateway_refund_id: str) -> Optional[dict[str, Any]]:
        now = now_utc_iso()
        db = get_db()
        db.execute(
            """
            UPDATE refund_operations
            SET gatewayRefundId = ?, updatedAt = ?
            WHERE id = ?
            """,
            (gateway_refund_id, now, op_id),
        )
        db.commit()
        return RefundRepository.find_by_id(op_id)

    @staticmethod
    def mark_refunded(op_id: str, gateway_refund_id: str) -> Optional[dict[str, Any]]:
        now = now_utc_iso()
        db = get_db()
        db.execute(
            """
            UPDATE refund_operations
            SET status = 'REFUNDED',
                gatewayRefundId = ?,
                errorCode = NULL,
                errorMessage = NULL,
                updatedAt = ?,
                processedAt = ?
            WHERE id = ?
            """,
            (gateway_refund_id, now, now, op_id),
        )
        db.commit()
        return RefundRepository.find_by_id(op_id)

    @staticmethod
    def mark_failed(op_id: str, error_code: str, error_message: str) -> Optional[dict[str, Any]]:
        now = now_utc_iso()
        db = get_db()
        db.execute(
            """
            UPDATE refund_operations
            SET status = 'REFUND_FAILED',
                errorCode = ?,
                errorMessage = ?,
                updatedAt = ?
            WHERE id = ?
            """,
            (str(error_code)[:80], str(error_message)[:500], now, op_id),
        )
        db.commit()
        return RefundRepository.find_by_id(op_id)

    @staticmethod
    def list_all(limit: int = 200) -> list[dict[str, Any]]:
        rows = get_db().execute(
            "SELECT * FROM refund_operations ORDER BY createdAt DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]

    @staticmethod
    def count_by_status() -> dict[str, int]:
        rows = get_db().execute(
            "SELECT status, COUNT(*) as count FROM refund_operations GROUP BY status"
        ).fetchall()
        return {row["status"]: row["count"] for row in rows}


refund_repository = RefundRepository()

