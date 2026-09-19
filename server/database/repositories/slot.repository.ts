// server/database/repositories/slot.repository.ts
import { getDb } from '../connection';
import { generateId, generateSlotWindows, getSlotGroup } from '../../utils/helpers';

export interface SlotRow {
  id: string;
  pumpId: string;
  date: string;
  timeWindow: string;
  slotGroup: string;
  capacity: number;
  bookedCount: number;
  status: string;
  version: number;
}

export const slotRepository = {
  /**
   * Get or generate slots for a pump on a date.
   * Auto-creates slot rows if they don't exist yet.
   */
  getForPumpDate(pumpId: string, date: string): SlotRow[] {
    const pumpExists = getDb().prepare('SELECT id FROM pumps WHERE id = ?').get(pumpId);
    if (!pumpExists) {
      return [];
    }

    let rows = getDb().prepare(
      'SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC'
    ).all(pumpId, date) as SlotRow[];

    if (rows.length === 0) {
      // Auto-generate slots for this pump/date
      this.generateSlots(pumpId, date);
      rows = getDb().prepare(
        'SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC'
      ).all(pumpId, date) as SlotRow[];
    }
    return rows;
  },

  generateSlots(pumpId: string, date: string, capacity: number = 4): void {
    const pumpExists = getDb().prepare('SELECT id FROM pumps WHERE id = ?').get(pumpId);
    if (!pumpExists) return;

    const windows = generateSlotWindows(6, 22);
    const insert = getDb().prepare(`
      INSERT OR IGNORE INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'AVAILABLE', 0)
    `);
    for (const w of windows) {
      const group = getSlotGroup(w);
      insert.run(generateId('slot'), pumpId, date, w, group, capacity);
    }
  },

  /**
   * Optimistic lock: increment bookedCount only if version matches.
   * Returns true if the lock was acquired successfully.
   */
  lockSlot(pumpId: string, date: string, timeWindow: string, expectedVersion: number): boolean {
    const result = getDb().prepare(`
      UPDATE slots
      SET bookedCount = bookedCount + 1,
          version = version + 1,
          status = CASE
            WHEN bookedCount + 1 >= capacity THEN 'BOOKED'
            WHEN bookedCount + 1 >= capacity - 1 THEN 'ALMOST_FULL'
            ELSE 'AVAILABLE'
          END
      WHERE pumpId = ? AND date = ? AND timeWindow = ? AND version = ? AND bookedCount < capacity
    `).run(pumpId, date, timeWindow, expectedVersion);
    return result.changes > 0;
  },

  /**
   * Release a slot (on cancellation/expiry)
   */
  releaseSlot(pumpId: string, date: string, timeWindow: string): boolean {
    const result = getDb().prepare(`
      UPDATE slots
      SET bookedCount = MAX(0, bookedCount - 1),
          version = version + 1,
          status = CASE
            WHEN MAX(0, bookedCount - 1) >= capacity THEN 'BOOKED'
            WHEN MAX(0, bookedCount - 1) >= capacity - 1 THEN 'ALMOST_FULL'
            ELSE 'AVAILABLE'
          END
      WHERE pumpId = ? AND date = ? AND timeWindow = ?
    `).run(pumpId, date, timeWindow);
    return result.changes > 0;
  },

  findSlot(pumpId: string, date: string, timeWindow: string): SlotRow | null {
    return getDb().prepare(
      'SELECT * FROM slots WHERE pumpId = ? AND date = ? AND timeWindow = ?'
    ).get(pumpId, date, timeWindow) as SlotRow | null;
  },
};
