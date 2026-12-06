# server/database/migrate.py — Controlled release-phase database migration & catalog bootstrap CLI
"""
Run once per deployment release (e.g., Render `preDeployCommand`), never concurrently across N workers.

Usage:
  python -m server.database.migrate
  python -m server.database.migrate --check-only
"""
import argparse
from pathlib import Path
import sys

from server.config import config
from server.database.connection import close_db, get_db, init_db_pool
from server.database.migrations import get_applied_migrations, run_all_migrations
from server.database.migrations.migration_012_phase2_database_foundation import (
    _has_duplicate_active_bookings,
    _has_duplicate_payment_ids,
)
from server.database.seed import ensure_super_admin_bootstrap, seed_database, seed_fuel_products_catalog
from server.utils.logger import create_logger

log = create_logger("ReleaseMigrate")


def _run_alembic_upgrade() -> bool:
    """Attempt Alembic `upgrade head` if alembic.ini is present; return False cleanly if unavailable."""
    root_dir = Path(__file__).resolve().parent.parent.parent
    alembic_ini = root_dir / "alembic.ini"
    if not alembic_ini.is_file():
        return False

    from alembic import command
    from alembic.config import Config

    alembic_cfg = Config(str(alembic_ini))
    alembic_cfg.set_main_option("script_location", str(root_dir / "server" / "database" / "alembic"))
    if config.DATABASE_URL:
        url = config.DATABASE_URL
        if url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
        elif url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg://", 1)
        alembic_cfg.set_main_option("sqlalchemy.url", url)

    command.upgrade(alembic_cfg, "head")
    return True


def run_controlled_migration(check_only: bool = False) -> int:
    init_db_pool()
    try:
        db = get_db()
        if check_only:
            applied = get_applied_migrations(db)
            dup_bookings = False
            dup_payments = False
            try:
                dup_bookings = _has_duplicate_active_bookings(db)
                dup_payments = _has_duplicate_payment_ids(db)
            except Exception:
                pass
            log.info(
                "Migration check completed",
                {
                    "engine": "PostgreSQL" if config.is_postgres else "SQLite",
                    "appliedVersions": sorted(applied),
                    "duplicateActiveBookingsPresent": dup_bookings,
                    "duplicatePaymentIdsPresent": dup_payments,
                },
            )
            return 0

        try:
            used_alembic = _run_alembic_upgrade()
            if used_alembic:
                log.info("Alembic upgrade head completed cleanly")
            else:
                run_all_migrations(db)
        except Exception as exc:
            log.warn(f"Alembic upgrade skipped/failed ({exc}); falling back to idempotent migration runner")
            run_all_migrations(db)

        row = db.execute("SELECT COUNT(*) as count FROM fuel_products").fetchone()
        if not row or row["count"] == 0:
            if config.demo_mode_allowed:
                seed_database(db)
            else:
                seed_fuel_products_catalog(db)
        ensure_super_admin_bootstrap(db)
        log.info("Controlled release migration and bootstrap completed")
        return 0
    finally:
        close_db()


def main() -> int:
    parser = argparse.ArgumentParser(description="FuelSlot controlled database migration runner")
    parser.add_argument("--check-only", action="store_true", help="Inspect migration state and duplicate guards without writing")
    args = parser.parse_args()
    return run_controlled_migration(check_only=args.check_only)


if __name__ == "__main__":
    sys.exit(main())

