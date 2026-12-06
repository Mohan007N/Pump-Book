"""Phase 3 booking, payment and QR reliability (migration 013)

Revision ID: 20261206_03
Revises: 20261206_02
Create Date: 2026-12-06 12:15:00
"""
from alembic import op

from server.database.migrations import _record_migration, ensure_schema_migrations_table
from server.database.migrations.alembic_adapter import get_migration_db
from server.database.migrations.migration_013_phase3_booking_qr_reliability import (
    down as migration_013_down,
    up as migration_013_up,
)

revision = "20261206_03"
down_revision = "20261206_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    db = get_migration_db(op.get_bind())
    ensure_schema_migrations_table(db)
    migration_013_up(db)
    _record_migration(db, "013", "phase3_booking_qr_reliability")


def downgrade() -> None:
    db = get_migration_db(op.get_bind())
    ensure_schema_migrations_table(db)
    migration_013_down(db)
    db.execute("DELETE FROM schema_migrations WHERE version = ?", ("013",))

