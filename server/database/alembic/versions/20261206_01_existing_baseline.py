"""Existing baseline schema (migrations 001-011)

Revision ID: 20261206_01
Revises:
Create Date: 2026-12-06 10:00:00
"""
from alembic import op

from server.database.migrations.alembic_adapter import get_migration_db
from server.database.migrations import (
    MIGRATIONS,
    _record_migration,
    ensure_schema_migrations_table,
    get_applied_migrations,
)

revision = "20261206_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    db = get_migration_db(op.get_bind())
    applied = get_applied_migrations(db)
    ensure_schema_migrations_table(db)
    for version, name, fn in MIGRATIONS:
        if version in ("012", "013"):
            continue
        if version not in applied:
            fn(db)
            _record_migration(db, version, name)


def downgrade() -> None:
    # Baseline tables hold existing production customer/station/payment records and must never be dropped automatically.
    pass
