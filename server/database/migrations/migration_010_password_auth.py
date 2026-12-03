# server/database/migrations/migration_010_password_auth.py
# Safe Migration: Username column on users, password reset tokens, and staff invite email/code columns.
from typing import Any
from server.database.migrations.migration_009_production_hardening import _add_column_if_missing
from server.utils.logger import create_logger

log = create_logger("Migration010")


def up(db: Any) -> None:
    log.info("Applying migration_010_password_auth...")

    # 1. Users table: optional unique username for email/username + password login
    _add_column_if_missing(db, "users", "username", "TEXT")
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)")

    # 2. Staff invitations: email & one-time hashed invite code for owner-invited attendants
    _add_column_if_missing(db, "staff", "email", "TEXT")
    _add_column_if_missing(db, "staff", "invite_code_hash", "TEXT")
    db.execute("CREATE INDEX IF NOT EXISTS idx_staff_email ON staff(email)")

    # 3. Password reset tokens (single-use, time-limited hashed tokens)
    db.execute("""
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at TEXT NOT NULL,
            used_at TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    """)
    db.execute("CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id)")

    if hasattr(db, "commit"):
        db.commit()
    log.info("migration_010_password_auth completed successfully")

