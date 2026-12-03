# server/database/migrations/migration_009_production_hardening.py
# Safe Migration: Persistent OTP challenges, webhook deduplication, owner pump applications,
# atomic QR token hashes, and reservation expiration fields.
from typing import Any
from server.config import config
from server.utils.logger import create_logger

log = create_logger("Migration009")


def _get_columns(db: Any, table_name: str) -> set[str]:
    if config.is_postgres:
        cursor = db.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_name = ?",
            (table_name.lower(),),
        )
        return {str(row["column_name"] if isinstance(row, dict) or hasattr(row, "keys") else row[0]).lower() for row in cursor.fetchall()}
    cursor = db.execute(f"PRAGMA table_info({table_name})")
    return {str(row["name"] if isinstance(row, dict) or hasattr(row, "keys") else row[1]).lower() for row in cursor.fetchall()}


def _add_column_if_missing(db: Any, table_name: str, column_name: str, column_def: str) -> None:
    try:
        cols = _get_columns(db, table_name)
        if column_name.lower() not in cols:
            db.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_def}")
            log.info(f"Added {column_name} column to {table_name} table")
    except Exception as exc:
        log.warn(f"Note adding {column_name} to {table_name}: {exc}")


def up(db: Any) -> None:
    log.info("Applying migration_009_production_hardening...")

    # 1. Persistent Hashed OTP Challenge Store (shared fallback across workers when Redis is unavailable)
    db.execute("""
        CREATE TABLE IF NOT EXISTS otp_challenges (
            phone TEXT PRIMARY KEY,
            otp_hash TEXT NOT NULL,
            expires_at DOUBLE PRECISION NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            resend_after DOUBLE PRECISION NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    # 2. Durable Razorpay Webhook Event Store for strict idempotency & out-of-order protection
    db.execute("""
        CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
            event_id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            payload TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'RECEIVED',
            processed_at TEXT,
            created_at TEXT NOT NULL
        )
    """)

    # 3. Owner Station Ownership Applications
    db.execute("""
        CREATE TABLE IF NOT EXISTS pump_applications (
            id TEXT PRIMARY KEY,
            owner_user_id TEXT NOT NULL,
            pump_id TEXT NOT NULL,
            business_name TEXT,
            gst_number TEXT,
            license_number TEXT,
            bank_account_last4 TEXT,
            ifsc_code TEXT,
            upi_id TEXT,
            documents_json TEXT,
            status TEXT NOT NULL DEFAULT 'PENDING',
            review_notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)

    # 4. Bookings hardening columns (opaque QR token hash, atomic redemption, hold expiry, invoice)
    _add_column_if_missing(db, "bookings", "qrTokenHash", "TEXT")
    _add_column_if_missing(db, "bookings", "qrRedeemedAt", "TEXT")
    _add_column_if_missing(db, "bookings", "qrRedeemedBy", "TEXT")
    _add_column_if_missing(db, "bookings", "expiresAt", "TEXT")
    _add_column_if_missing(db, "bookings", "invoiceNumber", "TEXT")

    # 5. Pumps hardening columns
    _add_column_if_missing(db, "pumps", "businessDetails", "TEXT")
    _add_column_if_missing(db, "pumps", "submittedAt", "TEXT")
    _add_column_if_missing(db, "pumps", "reviewedAt", "TEXT")
    _add_column_if_missing(db, "pumps", "rejectionReason", "TEXT")
    _add_column_if_missing(db, "pumps", "slotCapacity", "INTEGER DEFAULT 4")

    # 6. Indexes
    indexes = [
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_qr_token_hash ON bookings(qrTokenHash) WHERE qrTokenHash IS NOT NULL",
        "CREATE INDEX IF NOT EXISTS idx_bookings_status_expires ON bookings(bookingStatus, expiresAt)",
        "CREATE INDEX IF NOT EXISTS idx_pump_applications_owner ON pump_applications(owner_user_id)",
        "CREATE INDEX IF NOT EXISTS idx_pump_applications_pump ON pump_applications(pump_id)",
    ]
    for stmt in indexes:
        try:
            db.execute(stmt)
        except Exception as exc:
            log.warn(f"Note creating index: {exc}")

    if hasattr(db, "commit"):
        db.commit()
    log.info("migration_009_production_hardening completed successfully")

