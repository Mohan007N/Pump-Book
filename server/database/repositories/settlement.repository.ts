// server/database/repositories/settlement.repository.ts
import { getDb } from '../connection';

export const settlementRepository = {
  findAll(pumpId?: string): any[] {
    if (pumpId) {
      return getDb().prepare('SELECT * FROM settlements WHERE pumpId = ? ORDER BY date DESC').all(pumpId) as any[];
    }
    return getDb().prepare('SELECT * FROM settlements ORDER BY date DESC').all() as any[];
  },

  findById(id: string): any | null {
    return getDb().prepare('SELECT * FROM settlements WHERE id = ?').get(id) as any | null;
  },

  create(settlement: any): any {
    getDb().prepare(`
      INSERT INTO settlements (id, date, pumpName, pumpId, totalOrders, grossAmount, platformFee, netPayout, status, payoutUtr)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      settlement.id, settlement.date, settlement.pumpName, settlement.pumpId || null,
      settlement.totalOrders, settlement.grossAmount, settlement.platformFee,
      settlement.netPayout, settlement.status || 'PENDING', settlement.payoutUtr || null
    );
    return this.findById(settlement.id);
  },

  totalPlatformRevenue(): number {
    const row = getDb().prepare('SELECT COALESCE(SUM(platformFee), 0) as total FROM settlements').get() as { total: number };
    return row.total;
  },

  count(): number {
    return (getDb().prepare('SELECT COUNT(*) as count FROM settlements').get() as { count: number }).count;
  },
};
