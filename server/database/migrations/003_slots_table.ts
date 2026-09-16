// server/database/migrations/003_slots_table.ts — Time slot management with optimistic locking
import { DatabaseSync } from 'node:sqlite';

export function up(db: DatabaseSync) {
  db.exec(`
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
  `);
}
