// server/jobs/dailySettlement.job.ts — Generate T+1 settlement records
import { bookingRepository } from '../database/repositories/booking.repository';
import { settlementRepository } from '../database/repositories/settlement.repository';
import { pumpRepository } from '../database/repositories/pump.repository';
import { generateId, formatDateDisplay } from '../utils/helpers';
import { createLogger } from '../utils/logger';

const log = createLogger('Job:DailySettlement');

export function dailySettlementHandler() {
  // Aggregate completed bookings by pump for yesterday
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatDateDisplay(yesterday);

  const allBookings = bookingRepository.findAll();
  const completedYesterday = allBookings.filter(
    (b: any) => b.bookingStatus === 'COMPLETED' && b.date === yesterdayStr
  );

  if (completedYesterday.length === 0) return;

  // Group by pumpId
  const byPump: Record<string, any[]> = {};
  for (const b of completedYesterday) {
    if (!byPump[b.pumpId]) byPump[b.pumpId] = [];
    byPump[b.pumpId].push(b);
  }

  let createdCount = 0;
  for (const [pumpId, bookings] of Object.entries(byPump)) {
    const pump = pumpRepository.findById(pumpId);
    const grossAmount = bookings.reduce((sum: number, b: any) => sum + (b.actualAmount || b.estimatedAmount), 0);
    const platformFee = Math.round(grossAmount * 0.05); // 5% platform fee
    const netPayout = grossAmount - platformFee;

    // Check if settlement already exists for this pump+date
    const existingSettlements = settlementRepository.findAll(pumpId);
    const alreadyExists = existingSettlements.some((s: any) => s.date === yesterdayStr);
    if (alreadyExists) continue;

    settlementRepository.create({
      id: generateId('stl'),
      date: yesterdayStr,
      pumpName: pump?.name || 'Unknown',
      pumpId,
      totalOrders: bookings.length,
      grossAmount,
      platformFee,
      netPayout,
      status: 'PROCESSING',
    });
    createdCount++;
  }

  if (createdCount > 0) {
    log.info(`Created ${createdCount} settlement record(s) for ${yesterdayStr}`);
  }
}
