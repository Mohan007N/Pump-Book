// server/database/repositories/staff.repository.ts
import { getDb } from '../connection';

export const staffRepository = {
  findAll(pumpId?: string): any[] {
    if (pumpId) {
      return getDb().prepare('SELECT * FROM staff WHERE pumpId = ? ORDER BY name ASC').all(pumpId) as any[];
    }
    return getDb().prepare('SELECT * FROM staff ORDER BY name ASC').all() as any[];
  },

  findById(id: string): any | null {
    return getDb().prepare('SELECT * FROM staff WHERE id = ?').get(id) as any | null;
  },

  create(staff: any): any {
    getDb().prepare(`
      INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings, pumpId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      staff.id, staff.name, staff.phone, staff.role,
      staff.assignedDispenser, staff.shift, staff.status || 'ACTIVE',
      staff.ratings || 4.5, staff.pumpId || null
    );
    return this.findById(staff.id);
  },

  delete(id: string): boolean {
    const result = getDb().prepare('DELETE FROM staff WHERE id = ?').run(id);
    return result.changes > 0;
  },

  count(): number {
    return (getDb().prepare('SELECT COUNT(*) as count FROM staff').get() as { count: number }).count;
  },
};
