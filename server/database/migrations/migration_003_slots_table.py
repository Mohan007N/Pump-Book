# server/database/migrations/migration_003_slots_table.py — Slots table with optimistic concurrency locking
import sqlite3

def up(db: sqlite3.Connection) -> None:
    db.executescript("""
    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      pumpId TEXT NOT NULL,
      date TEXT NOT NULL,
      timeWindow TEXT NOT NULL,
      slotGroup TEXT NOT NULL DEFAULT 'morning',
      capacity INTEGER NOT NULL DEFAULT 4,
      bookedCount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      version INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (pumpId) REFERENCES pumps(id),
      UNIQUE(pumpId, date, timeWindow)
    );

    CREATE INDEX IF NOT EXISTS idx_slots_pump_date ON slots(pumpId, date);
    CREATE INDEX IF NOT EXISTS idx_slots_status ON slots(status);
    """)
    db.commit()
