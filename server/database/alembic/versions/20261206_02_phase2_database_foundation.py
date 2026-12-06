"""Phase 2 database foundation (migration 012)

Revision ID: 20261206_02
Revises: 20261206_01
Create Date: 2026-12-06 10:30:00
"""
from alembic import op

from server.database.migrations.alembic_adapter import get_migration_db
from server.database.migrations import _record_migration, ensure_schema_migrations_table
from server.database.migrations.migration_012_phase2_database_foundation import (
    down as migration_012_down,
    up as migration_012_up,
)

revision = "20261206_02"
down_revision = "20261206_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    db = get_migration_db(op.get_bind())
    ensure_schema_migrations_table(db)
    migration_012_up(db)
    _record_migration(db, "012", "phase2_database_foundation")


def downgrade() -> None:
    db = get_migration_db(op.get_bind())
    ensure_schema_migrations_table(db)
    migration_012_down(db)
    db.execute("DELETE FROM schema_migrations WHERE version = ?", ("012",))
