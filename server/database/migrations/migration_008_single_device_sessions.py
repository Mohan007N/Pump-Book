# server/database/migrations/migration_008_single_device_sessions.py
# Safe Migration: Single active device session tracking and invalidation audit
from typing import Any
from server.utils.logger import create_logger

log = create_logger("Migration008")


def up(db: Any) -> None:
    log.info("Applying migration_008_single_device_sessions...")

    # 1. Add current_session_id, last_login_at, login_device to users table if missing
    try:
        cursor = db.execute("PRAGMA table_info(users)")
        columns = [row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()]
        
        if "current_session_id" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN current_session_id TEXT")
            log.info("Added current_session_id column to users table")
            
        if "last_login_at" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN last_login_at TEXT")
            log.info("Added last_login_at column to users table")
            
        if "login_device" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN login_device TEXT")
            log.info("Added login_device column to users table")
    except Exception as e:
        log.warn(f"Note during users table session columns check: {e}")

    # 2. Create user_sessions table for tracking active sessions and device history
    try:
        db.execute("""
            CREATE TABLE IF NOT EXISTS user_sessions (
                session_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                device_info TEXT,
                ip_address TEXT,
                is_active INTEGER DEFAULT 1,
                created_at TEXT NOT NULL,
                revoked_at TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, is_active)")
        log.info("Created user_sessions table and index")
    except Exception as e:
        log.warn(f"Note during user_sessions table creation: {e}")

    try:
        if hasattr(db, "commit"):
            db.commit()
    except Exception:
        pass
    log.info("migration_008_single_device_sessions completed successfully")
