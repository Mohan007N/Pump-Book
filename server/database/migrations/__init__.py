# server/database/migrations/__init__.py — Version-tracked unified migration runner
from datetime import datetime, timezone
from typing import Any, Callable

from server.database.migrations.migration_001_initial_schema import up as migration_001
from server.database.migrations.migration_002_users_auth import up as migration_002
from server.database.migrations.migration_003_slots_table import up as migration_003
from server.database.migrations.migration_004_fuel_prices import up as migration_004
from server.database.migrations.migration_005_payments import up as migration_005
from server.database.migrations.migration_006_cloud_ready import up as migration_006
from server.database.migrations.migration_007_role_simplification import up as migration_007
from server.database.migrations.migration_008_single_device_sessions import up as migration_008
from server.database.migrations.migration_009_production_hardening import up as migration_009
from server.database.migrations.migration_010_password_auth import up as migration_010
from server.database.migrations.migration_011_station_verification_claims import up as migration_011
from server.database.migrations.migration_012_phase2_database_foundation import (
    down as migration_012_down,
    up as migration_012,
)
from server.database.migrations.migration_013_phase3_booking_qr_reliability import (
    up as migration_013,
)

MIGRATIONS: list[tuple[str, str, Callable[[Any], None]]] = [
    ("001", "initial_schema", migration_001),
    ("002", "users_auth", migration_002),
    ("003", "slots_table", migration_003),
    ("004", "fuel_prices", migration_004),
    ("005", "payments", migration_005),
    ("006", "cloud_ready", migration_006),
    ("007", "role_simplification", migration_007),
    ("008", "single_device_sessions", migration_008),
    ("009", "production_hardening", migration_009),
    ("010", "password_auth", migration_010),
    ("011", "station_verification_claims", migration_011),
    ("012", "phase2_database_foundation", migration_012),
    ("013", "phase3_booking_qr_reliability", migration_013),
]


def ensure_schema_migrations_table(db: Any) -> None:
    """Ensure durable version tracking exists without touching existing domain tables."""
    db.execute("""
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
    """)


def get_applied_migrations(db: Any) -> set[str]:
    """Return all recorded migration version strings."""
    ensure_schema_migrations_table(db)
    rows = db.execute("SELECT version FROM schema_migrations").fetchall()
    versions: set[str] = set()
    for row in rows:
        if isinstance(row, dict) or hasattr(row, "keys"):
            versions.add(str(row["version"]))
        else:
            versions.add(str(row[0]))
    return versions


def _record_migration(db: Any, version: str, name: str) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    existing = db.execute(
        "SELECT 1 FROM schema_migrations WHERE version = ?",
        (version,),
    ).fetchone()
    if not existing:
        db.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (version, name, now_iso),
        )


def run_all_migrations(db: Any, force: bool = False) -> None:
    """
    Execute pending migrations in deterministic order with schema_migrations version tracking.
    Each individual migration remains idempotent for safe upgrades from pre-tracked databases.
    """
    applied = set() if force else get_applied_migrations(db)
    ensure_schema_migrations_table(db)

    for version, name, migrate_fn in MIGRATIONS:
        if not force and version in applied:
            continue
        migrate_fn(db)
        _record_migration(db, version, name)

    if hasattr(db, "commit"):
        db.commit()


def rollback_phase2_migration(db: Any) -> None:
    """Reversibly downgrade Phase 2 foundation changes (`012`) and remove its tracking row."""
    ensure_schema_migrations_table(db)
    migration_012_down(db)
    db.execute("DELETE FROM schema_migrations WHERE version = ?", ("012",))
    if hasattr(db, "commit"):
        db.commit()
