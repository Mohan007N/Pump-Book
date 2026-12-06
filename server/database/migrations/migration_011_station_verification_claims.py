# server/database/migrations/migration_011_station_verification_claims.py
# Migration: Full Station Registration, Existing Google Places Claim, Private Documents & Super Admin Verification Audit Trail
from typing import Any
from server.config import config
from server.utils.logger import create_logger

log = create_logger("Migration011")


def _get_columns(db: Any, table_name: str) -> set[str]:
    if config.is_postgres:
        cursor = db.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_name = ?",
            (table_name.lower(),),
        )
        return {
            str(row["column_name"] if isinstance(row, dict) or hasattr(row, "keys") else row[0]).lower()
            for row in cursor.fetchall()
        }
    cursor = db.execute(f"PRAGMA table_info({table_name})")
    return {
        str(row["name"] if isinstance(row, dict) or hasattr(row, "keys") else row[1]).lower()
        for row in cursor.fetchall()
    }


def _add_column_if_missing(db: Any, table_name: str, column_name: str, column_def: str) -> None:
    try:
        cols = _get_columns(db, table_name)
        if column_name.lower() not in cols:
            db.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_def}")
            log.info(f"Added {column_name} column to {table_name}")
    except Exception as exc:
        log.warn(f"Note adding {column_name} to {table_name}: {exc}")


def up(db: Any) -> None:
    log.info("Applying migration_011_station_verification_claims...")

    # 1. Extend pumps table for Google Place ID linkage, owner contact & suspension audit
    _add_column_if_missing(db, "pumps", "googlePlaceId", "TEXT")
    _add_column_if_missing(db, "pumps", "district", "TEXT")
    _add_column_if_missing(db, "pumps", "pincode", "TEXT")
    _add_column_if_missing(db, "pumps", "contactEmail", "TEXT")
    _add_column_if_missing(db, "pumps", "ownerName", "TEXT")
    _add_column_if_missing(db, "pumps", "ownerPhone", "TEXT")
    _add_column_if_missing(db, "pumps", "applicationId", "TEXT")
    _add_column_if_missing(db, "pumps", "isVerifiedPartner", "INTEGER DEFAULT 1")
    _add_column_if_missing(db, "pumps", "suspendedAt", "TEXT")
    _add_column_if_missing(db, "pumps", "suspensionReason", "TEXT")

    # 2. Unified Station Registration & Existing Claim Applications Table
    db.execute("""
        CREATE TABLE IF NOT EXISTS station_applications (
            id TEXT PRIMARY KEY,
            application_type TEXT NOT NULL,
            applicant_user_id TEXT NOT NULL,
            station_id TEXT,
            google_place_id TEXT,
            external_station_id TEXT,
            external_source TEXT,
            station_name TEXT NOT NULL,
            brand TEXT NOT NULL,
            address TEXT NOT NULL,
            area TEXT,
            city TEXT NOT NULL,
            district TEXT,
            state TEXT,
            pincode TEXT,
            latitude DOUBLE PRECISION NOT NULL,
            longitude DOUBLE PRECISION NOT NULL,
            contact_number TEXT NOT NULL,
            official_email TEXT,
            owner_name TEXT NOT NULL,
            owner_phone TEXT NOT NULL,
            owner_email TEXT,
            open_hours TEXT DEFAULT '06:00 AM - 11:00 PM',
            fuels_json TEXT,
            slot_capacity INTEGER DEFAULT 4,
            business_details_json TEXT,
            authority_confirmed INTEGER NOT NULL DEFAULT 0,
            correction_notes TEXT,
            original_external_snapshot_json TEXT,
            duplicate_warnings_json TEXT,
            status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
            submitted_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            reviewed_at TEXT,
            reviewed_by TEXT,
            review_notes TEXT,
            rejection_reason TEXT,
            additional_info_request TEXT
        )
    """)

    # 3. Private Station Documents Metadata Table
    db.execute("""
        CREATE TABLE IF NOT EXISTS station_documents (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            uploaded_by TEXT NOT NULL,
            doc_type TEXT NOT NULL,
            original_filename TEXT NOT NULL,
            stored_filename TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            file_size INTEGER NOT NULL,
            sha256_hash TEXT NOT NULL,
            storage_path TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    # 4. Immutable Station Verification Audit History Table
    db.execute("""
        CREATE TABLE IF NOT EXISTS station_verification_audit_logs (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            station_id TEXT,
            actor_user_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            previous_status TEXT,
            new_status TEXT NOT NULL,
            notes TEXT,
            metadata_json TEXT,
            created_at TEXT NOT NULL
        )
    """)

    # 5. Indexes & Uniqueness Constraints
    indexes = [
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_pumps_google_place_id ON pumps(googlePlaceId) WHERE googlePlaceId IS NOT NULL AND googlePlaceId != ''",
        "CREATE INDEX IF NOT EXISTS idx_sa_applicant ON station_applications(applicant_user_id)",
        "CREATE INDEX IF NOT EXISTS idx_sa_status ON station_applications(status)",
        "CREATE INDEX IF NOT EXISTS idx_sa_type ON station_applications(application_type)",
        "CREATE INDEX IF NOT EXISTS idx_sa_station_id ON station_applications(station_id)",
        "CREATE INDEX IF NOT EXISTS idx_sa_place_id ON station_applications(google_place_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_sa_active_place_claim ON station_applications(google_place_id) WHERE google_place_id IS NOT NULL AND google_place_id != '' AND status IN ('PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED')",
        "CREATE INDEX IF NOT EXISTS idx_sd_application ON station_documents(application_id)",
        "CREATE INDEX IF NOT EXISTS idx_sval_application ON station_verification_audit_logs(application_id)",
        "CREATE INDEX IF NOT EXISTS idx_sval_station ON station_verification_audit_logs(station_id)",
    ]
    for stmt in indexes:
        try:
            db.execute(stmt)
        except Exception as exc:
            log.warn(f"Note creating index: {exc}")

    # 6. Mark existing pre-seeded PENDING registrations appropriately if unapproved
    try:
        db.execute("UPDATE pumps SET isVerifiedPartner = 1 WHERE approvalStatus = 'APPROVED' AND isVerifiedPartner IS NULL")
        db.execute("UPDATE pumps SET isVerifiedPartner = 0 WHERE approvalStatus != 'APPROVED'")
    except Exception as exc:
        log.warn(f"Note updating isVerifiedPartner backfill: {exc}")

    db.commit()
    log.info("migration_011_station_verification_claims applied successfully")

