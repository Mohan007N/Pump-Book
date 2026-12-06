# server/database/migrations/migration_012_phase2_database_foundation.py
# Phase 2 Database Foundation:
#   - Fix broken idx_slots_pump_date_slot (slots uses `timeWindow`, not `timeSlot`)
#   - Add durable `refund_operations` table with REFUND_PENDING / REFUND_PROCESSING / REFUNDED / REFUND_FAILED states
#   - Add S3-compatible document storage metadata columns (`storage_backend`, `object_key`)
#   - Add data-checked unique constraints and query indexes
#   - Support safe upgrade (`up`) and reversible downgrade (`down`) without dropping existing tables
from typing import Any
from server.config import config
from server.database.migrations.migration_011_station_verification_claims import _add_column_if_missing
from server.utils.logger import create_logger

log = create_logger("Migration012")


def _safe_create_index(db: Any, stmt: str) -> None:
    try:
        db.execute(stmt)
    except Exception as exc:
        log.warn(f"Note creating index: {exc}")


def _has_duplicate_active_bookings(db: Any) -> bool:
    try:
        row = db.execute(
            """
            SELECT COUNT(*) as cnt FROM (
                SELECT customerId, pumpId, date, timeSlot
                FROM bookings
                WHERE customerId IS NOT NULL
                  AND bookingStatus IN ('INITIATED', 'HOLDING', 'AWAITING_PAYMENT', 'CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING')
                GROUP BY customerId, pumpId, date, timeSlot
                HAVING COUNT(*) > 1
            ) dup
            """
        ).fetchone()
        return bool(row and int(row["cnt"] if isinstance(row, dict) or hasattr(row, "keys") else row[0]) > 0)
    except Exception:
        return True


def _has_duplicate_payment_ids(db: Any) -> bool:
    try:
        row = db.execute(
            """
            SELECT COUNT(*) as cnt FROM (
                SELECT razorpayPaymentId
                FROM payment_transactions
                WHERE razorpayPaymentId IS NOT NULL AND razorpayPaymentId != ''
                GROUP BY razorpayPaymentId
                HAVING COUNT(*) > 1
            ) dup
            """
        ).fetchone()
        return bool(row and int(row["cnt"] if isinstance(row, dict) or hasattr(row, "keys") else row[0]) > 0)
    except Exception:
        return True


def up(db: Any) -> None:
    log.info("Applying migration_012_phase2_database_foundation...")

    # 1. Durable Refund Operations table with strict state progression & idempotency
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS refund_operations (
            id TEXT PRIMARY KEY,
            idempotencyKey TEXT NOT NULL UNIQUE,
            bookingId TEXT NOT NULL,
            paymentTransactionId TEXT,
            razorpayPaymentId TEXT,
            gatewayRefundId TEXT UNIQUE,
            amount DOUBLE PRECISION NOT NULL,
            amountPaise INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'INR',
            status TEXT NOT NULL DEFAULT 'REFUND_PENDING',
            reason TEXT,
            errorCode TEXT,
            errorMessage TEXT,
            attempts INTEGER NOT NULL DEFAULT 0,
            createdAt TEXT NOT NULL,
            updatedAt TEXT NOT NULL,
            processedAt TEXT,
            FOREIGN KEY (bookingId) REFERENCES bookings(id) ON DELETE CASCADE,
            FOREIGN KEY (paymentTransactionId) REFERENCES payment_transactions(id)
        )
        """
    )

    # 2. Private Object Storage metadata columns (safe additive evolution on station_documents)
    _add_column_if_missing(db, "station_documents", "storage_backend", "TEXT DEFAULT 'local'")
    _add_column_if_missing(db, "station_documents", "object_key", "TEXT")

    # 3. Fix broken slots composite index (`timeWindow`, not `timeSlot`) and add justified indexes
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_slots_pump_date_timewindow ON slots(pumpId, date, timeWindow)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_bookings_customer_date_status ON bookings(customerId, date, bookingStatus)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_payment_transactions_refund_status ON payment_transactions(refundStatus)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_status ON payment_transactions(bookingId, status)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(userId, read)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_refund_ops_booking ON refund_operations(bookingId)")
    _safe_create_index(db, "CREATE INDEX IF NOT EXISTS idx_refund_ops_status ON refund_operations(status)")
    _safe_create_index(
        db,
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_ops_active_booking "
        "ON refund_operations(bookingId) "
        "WHERE status IN ('REFUND_PENDING', 'REFUND_PROCESSING', 'REFUNDED')",
    )

    # 4. Data-checked unique constraints (skip safely if legacy dev DB contains duplicates)
    if not _has_duplicate_active_bookings(db):
        _safe_create_index(
            db,
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_unique_active_customer_slot "
            "ON bookings(customerId, pumpId, date, timeSlot) "
            "WHERE customerId IS NOT NULL "
            "AND bookingStatus IN ('INITIATED', 'HOLDING', 'AWAITING_PAYMENT', 'CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING')",
        )
    else:
        log.warn("Skipped idx_bookings_unique_active_customer_slot because duplicate active bookings already exist.")

    if not _has_duplicate_payment_ids(db):
        _safe_create_index(
            db,
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_payment_id "
            "ON payment_transactions(razorpayPaymentId) "
            "WHERE razorpayPaymentId IS NOT NULL AND razorpayPaymentId != ''",
        )
    else:
        log.warn("Skipped unique idx_payment_transactions_payment_id because duplicate razorpayPaymentId rows already exist.")

    if hasattr(db, "commit"):
        db.commit()
    log.info("migration_012_phase2_database_foundation applied successfully")


def down(db: Any) -> None:
    """Reversible rollback for Phase 2 schema additions (preserves all core customer/booking/payment tables)."""
    log.info("Rolling back migration_012_phase2_database_foundation...")
    index_drops = [
        "DROP INDEX IF EXISTS idx_bookings_unique_active_customer_slot",
        "DROP INDEX IF EXISTS idx_payment_transactions_payment_id",
        "DROP INDEX IF EXISTS idx_refund_ops_active_booking",
        "DROP INDEX IF EXISTS idx_refund_ops_status",
        "DROP INDEX IF EXISTS idx_refund_ops_booking",
        "DROP INDEX IF EXISTS idx_notifications_user_read",
        "DROP INDEX IF EXISTS idx_payment_transactions_booking_status",
        "DROP INDEX IF EXISTS idx_payment_transactions_refund_status",
        "DROP INDEX IF EXISTS idx_bookings_customer_date_status",
        "DROP INDEX IF EXISTS idx_slots_pump_date_timewindow",
    ]
    for stmt in index_drops:
        try:
            db.execute(stmt)
        except Exception as exc:
            log.warn(f"Note dropping index during rollback: {exc}")

    try:
        db.execute("DROP TABLE IF EXISTS refund_operations")
    except Exception as exc:
        log.warn(f"Note dropping refund_operations during rollback: {exc}")

    if config.is_postgres:
        for col in ("object_key", "storage_backend"):
            try:
                db.execute(f"ALTER TABLE station_documents DROP COLUMN IF EXISTS {col}")
            except Exception as exc:
                log.warn(f"Note dropping column {col}: {exc}")

    if hasattr(db, "commit"):
        db.commit()
    log.info("migration_012_phase2_database_foundation rolled back cleanly")

