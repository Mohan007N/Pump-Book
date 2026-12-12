# server/database/migrations/migration_007_role_simplification.py
# Safe Migration: Establish station ownership links, attendant invitations, and role boundaries
from typing import Any
from server.utils.logger import create_logger

log = create_logger("Migration007")


def up(db: Any) -> None:
    log.info("Applying migration_007_role_simplification...")

    # 1. Add ownerId column to pumps table if not already present
    try:
        cursor = db.execute("PRAGMA table_info(pumps)")
        columns = [row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()]
        if "ownerId" not in columns:
            db.execute("ALTER TABLE pumps ADD COLUMN ownerId TEXT")
            log.info("Added ownerId column to pumps table")
    except Exception as e:
        log.warn(f"Note during pumps table alteration: {e}")

    # 2. Add invitedBy and userId to staff table if not present
    try:
        cursor = db.execute("PRAGMA table_info(staff)")
        staff_cols = [row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()]
        if "invitedBy" not in staff_cols:
            db.execute("ALTER TABLE staff ADD COLUMN invitedBy TEXT")
            log.info("Added invitedBy column to staff table")
        if "userId" not in staff_cols:
            db.execute("ALTER TABLE staff ADD COLUMN userId TEXT")
            log.info("Added userId column to staff table")
    except Exception as e:
        log.warn(f"Note during staff table alteration: {e}")

    # 3. Add performance indexes
    try:
        db.execute("CREATE INDEX IF NOT EXISTS idx_pumps_ownerId ON pumps(ownerId)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_staff_phone ON staff(phone)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_staff_pumpId ON staff(pumpId)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_users_pumpId ON users(pumpId)")
    except Exception as e:
        log.warn(f"Note during index creation: {e}")

    # 4–6. Link seeded demo accounts ONLY when demo data actually exists (never inject demo staff in clean prod DBs)
    try:
        has_demo_pump = db.execute("SELECT 1 FROM pumps WHERE id = 'pump-hp-annanagar'").fetchone()
        has_demo_owner = db.execute("SELECT 1 FROM users WHERE id = 'user-owner-demo'").fetchone()
        has_demo_attendant = db.execute("SELECT 1 FROM users WHERE id = 'user-attendant-demo'").fetchone()

        if has_demo_pump and has_demo_owner:
            db.execute("""
                UPDATE pumps
                SET ownerId = 'user-owner-demo'
                WHERE id = 'pump-hp-annanagar' AND (ownerId IS NULL OR ownerId = '')
            """)
            db.execute("""
                UPDATE users
                SET pumpId = 'pump-hp-annanagar'
                WHERE id = 'user-owner-demo'
            """)

        if has_demo_pump and has_demo_attendant:
            db.execute("""
                UPDATE users
                SET pumpId = 'pump-hp-annanagar'
                WHERE id = 'user-attendant-demo'
            """)
            cursor = db.execute("SELECT id FROM staff WHERE phone = '+91 98400 12345'")
            if not cursor.fetchone():
                db.execute("""
                    INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings, pumpId, invitedBy, userId)
                    VALUES ('staff-demo-attendant', 'Ramesh Babu', '+91 98400 12345', 'Senior Attendant', 'Bay 1 (Express)', 'Morning (06:00 AM – 02:00 PM)', 'ACTIVE', 4.9, 'pump-hp-annanagar', 'user-owner-demo', 'user-attendant-demo')
                """)
                log.info("Seeded staff invitation for demo attendant (+91 98400 12345)")
    except Exception as e:
        log.warn(f"Note linking demo owner/attendant staff entry: {e}")

    db.commit()
    log.info("migration_007_role_simplification applied successfully")
