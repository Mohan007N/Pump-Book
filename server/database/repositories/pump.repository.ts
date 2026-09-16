// server/database/repositories/pump.repository.ts
import { getDb } from '../connection';

export interface PumpRow {
  id: string; name: string; brand: string; area: string; address: string; city: string;
  distanceKm: number; rating: number; totalReviews: number; isOpen: number; openHours: string;
  availableSlotsCount: number; approxServiceTime: string; fuels: string; prices: string;
  amenities: string; imageUrl: string; phone: string; approvalStatus: string;
  createdAt: string; updatedAt: string;
}

function deserializePump(row: PumpRow): any {
  return {
    ...row,
    isOpen: Boolean(row.isOpen),
    fuels: JSON.parse(row.fuels),
    prices: JSON.parse(row.prices),
    amenities: JSON.parse(row.amenities || '[]'),
  };
}

export const pumpRepository = {
  findAll(status?: string): any[] {
    let sql = 'SELECT * FROM pumps';
    const params: any[] = [];
    if (status) {
      sql += ' WHERE approvalStatus = ?';
      params.push(status);
    }
    sql += ' ORDER BY name ASC';
    const rows = getDb().prepare(sql).all(...params) as PumpRow[];
    return rows.map(deserializePump);
  },

  findById(id: string): any | null {
    const row = getDb().prepare('SELECT * FROM pumps WHERE id = ?').get(id) as PumpRow | null;
    return row ? deserializePump(row) : null;
  },

  create(p: any): any {
    const id = p.id || `pump-${Date.now()}`;
    getDb().prepare(`
      INSERT INTO pumps (
        id, name, brand, area, address, city, distanceKm, rating, totalReviews,
        isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
        amenities, imageUrl, phone, approvalStatus
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, p.name || 'New Station', p.brand || 'HP', p.area || 'City Center',
      p.address || '', p.city || 'Chennai', p.distanceKm || 3.5,
      p.rating || 5.0, p.totalReviews || 0, p.isOpen !== false ? 1 : 0,
      p.openHours || '24 Hours Open', p.availableSlotsCount || 16,
      p.approxServiceTime || '6-8 mins',
      JSON.stringify(p.fuels || ['petrol', 'diesel']),
      JSON.stringify(p.prices || { petrol: 100.75, diesel: 92.34 }),
      JSON.stringify(p.amenities || []),
      p.imageUrl || '', p.phone || '', p.approvalStatus || 'PENDING'
    );
    return this.findById(id)!;
  },

  updateStatus(id: string, status: 'APPROVED' | 'REJECTED'): boolean {
    const result = getDb().prepare("UPDATE pumps SET approvalStatus = ?, updatedAt = datetime('now') WHERE id = ?").run(status, id);
    return result.changes > 0;
  },

  search(filters: { brand?: string; fuelType?: string; isOpen?: boolean; city?: string }): any[] {
    let sql = 'SELECT * FROM pumps WHERE approvalStatus = ?';
    const params: any[] = ['APPROVED'];

    if (filters.brand) { sql += ' AND brand = ?'; params.push(filters.brand); }
    if (filters.isOpen !== undefined) { sql += ' AND isOpen = ?'; params.push(filters.isOpen ? 1 : 0); }
    if (filters.city) { sql += ' AND city = ?'; params.push(filters.city); }

    sql += ' ORDER BY rating DESC';
    let results = (getDb().prepare(sql).all(...params) as PumpRow[]).map(deserializePump);

    if (filters.fuelType) {
      results = results.filter((p: any) => p.fuels.includes(filters.fuelType));
    }
    return results;
  },

  count(): number {
    return (getDb().prepare('SELECT COUNT(*) as count FROM pumps').get() as { count: number }).count;
  },

  countByStatus(): Record<string, number> {
    const rows = getDb().prepare('SELECT approvalStatus, COUNT(*) as count FROM pumps GROUP BY approvalStatus').all() as { approvalStatus: string; count: number }[];
    return Object.fromEntries(rows.map(r => [r.approvalStatus, r.count]));
  },
};
