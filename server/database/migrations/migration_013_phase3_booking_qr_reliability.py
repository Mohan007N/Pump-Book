# server/database/migrations/migration_013_phase3_booking_qr_reliability.py
# Additive Phase 3 columns: persist slotBay and vehicleType on bookings for accurate attendant dispatch
from typing import Any
from server.config import config
from server.database.migrations.migration_011_station_verification_claims import _add_column_if_missing
from server.utils.logger import create_logger

log = create_logger("Migration013")


def up(db: Any) -> None:
    log.info("Applying migration_013_phase3_booking_qr_reliability...")
    _add_column_if_missing(db, "bookings", "slotBay", "TEXT")
    _add_column_if_missing(db, "bookings", "vehicleType", "TEXT")
    if hasattr(db, "commit"):
        db.commit()
    log.info("migration_013_phase3_booking_qr_reliability applied successfully")


def down(db: Any) -> None:
    log.info("Rolling back migration_013_phase3_booking_qr_reliability...")
    if config.is_postgres:
        for col in ("slotBay", "vehicleType"):
            try:
                db.execute(f"ALTER TABLE bookings DROP COLUMN IF EXISTS {col}")
            except Exception as exc:
                log.warn(f"Note dropping column {col}: {exc}")
    if hasattr(db, "commit"):
        db.commit()

