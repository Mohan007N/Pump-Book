// server/database/repositories/booking.repository.ts
import { getDb } from '../connection';

function deserializeBooking(row: any): any {
  return { ...row, timeline: JSON.parse(row.timeline) };
}

export const bookingRepository = {
  findAll(): any[] {
    const rows = getDb().prepare('SELECT * FROM bookings ORDER BY createdAt DESC').all() as any[];
    return rows.map(deserializeBooking);
  },

  findById(id: string): any | null {
    const row = getDb().prepare('SELECT * FROM bookings WHERE id = ? COLLATE NOCASE').get(id) as any;
    return row ? deserializeBooking(row) : null;
  },

  findByCustomerId(customerId: string): any[] {
    const rows = getDb().prepare('SELECT * FROM bookings WHERE customerId = ? ORDER BY createdAt DESC').all(customerId) as any[];
    return rows.map(deserializeBooking);
  },

  findByPumpId(pumpId: string): any[] {
    const rows = getDb().prepare('SELECT * FROM bookings WHERE pumpId = ? ORDER BY createdAt DESC').all(pumpId) as any[];
    return rows.map(deserializeBooking);
  },

  findActiveByPump(pumpId: string): any[] {
    const rows = getDb().prepare(
      "SELECT * FROM bookings WHERE pumpId = ? AND bookingStatus IN ('CONFIRMED', 'ARRIVING', 'FUELING') ORDER BY date ASC, timeSlot ASC"
    ).all(pumpId) as any[];
    return rows.map(deserializeBooking);
  },

  create(booking: any): any {
    getDb().prepare(`
      INSERT INTO bookings (
        id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
        customerPhone, vehicleNumber, date, timeSlot, fuelType, fuelRate,
        estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
        paymentStatus, bookingStatus, qrPayload, createdAt, actualAmount, actualLitres,
        refundAmount, completedAt, attendantName, timeline
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id, booking.pumpId, booking.pumpName, booking.pumpBrand,
      booking.pumpAddress, booking.customerId, booking.customerName,
      booking.customerPhone, booking.vehicleNumber, booking.date, booking.timeSlot,
      booking.fuelType, booking.fuelRate, booking.estimatedAmount,
      booking.estimatedLitres, booking.convenienceFee, booking.totalPaid,
      booking.paymentMethod, booking.paymentStatus, booking.bookingStatus,
      booking.qrPayload, booking.createdAt,
      booking.actualAmount ?? null, booking.actualLitres ?? null,
      booking.refundAmount ?? null, booking.completedAt ?? null,
      booking.attendantName ?? null, JSON.stringify(booking.timeline)
    );
    return booking;
  },

  updateStatus(id: string, status: string, additional?: any): any | null {
    const existing = this.findById(id);
    if (!existing) return null;

    const updatedTimeline = existing.timeline.map((t: any) => {
      if (t.status.toUpperCase() === status.toUpperCase()) {
        return { ...t, completed: true, time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) };
      }
      return t;
    });

    const fieldsToUpdate: string[] = ['bookingStatus = ?', 'timeline = ?'];
    const values: any[] = [status, JSON.stringify(updatedTimeline)];

    if (additional?.actualAmount !== undefined) { fieldsToUpdate.push('actualAmount = ?'); values.push(additional.actualAmount); }
    if (additional?.actualLitres !== undefined) { fieldsToUpdate.push('actualLitres = ?'); values.push(additional.actualLitres); }
    if (additional?.refundAmount !== undefined) { fieldsToUpdate.push('refundAmount = ?'); values.push(additional.refundAmount); }
    if (additional?.completedAt !== undefined) { fieldsToUpdate.push('completedAt = ?'); values.push(additional.completedAt); }
    if (additional?.attendantName !== undefined) { fieldsToUpdate.push('attendantName = ?'); values.push(additional.attendantName); }
    if (additional?.paymentStatus !== undefined) { fieldsToUpdate.push('paymentStatus = ?'); values.push(additional.paymentStatus); }

    values.push(id);
    getDb().prepare(`UPDATE bookings SET ${fieldsToUpdate.join(', ')} WHERE id = ? COLLATE NOCASE`).run(...values);
    return this.findById(id);
  },

  findExpiredConfirmed(): any[] {
    // Find CONFIRMED bookings with slot dates in the past
    const rows = getDb().prepare(
      "SELECT * FROM bookings WHERE bookingStatus = 'CONFIRMED'"
    ).all() as any[];
    return rows.map(deserializeBooking);
  },

  countByStatus(): Record<string, number> {
    const rows = getDb().prepare('SELECT bookingStatus, COUNT(*) as count FROM bookings GROUP BY bookingStatus').all() as { bookingStatus: string; count: number }[];
    return Object.fromEntries(rows.map(r => [r.bookingStatus, r.count]));
  },

  totalGMV(): number {
    const row = getDb().prepare('SELECT COALESCE(SUM(totalPaid), 0) as total FROM bookings').get() as { total: number };
    return row.total;
  },

  count(): number {
    return (getDb().prepare('SELECT COUNT(*) as count FROM bookings').get() as { count: number }).count;
  },
};
