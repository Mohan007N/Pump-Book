// server/jobs/expireBookings.job.ts — Auto-expire stale confirmed bookings
import { bookingRepository } from '../database/repositories/booking.repository';
import { slotRepository } from '../database/repositories/slot.repository';
import { eventBus } from '../events/eventBus';
import { isSlotExpired } from '../utils/helpers';
import { createLogger } from '../utils/logger';

const log = createLogger('Job:ExpireBookings');

export function expireBookingsHandler() {
  const confirmedBookings = bookingRepository.findExpiredConfirmed();
  let expiredCount = 0;

  for (const booking of confirmedBookings) {
    // Check if the slot time window has passed
    if (isSlotExpired(booking.timeSlot, booking.date)) {
      bookingRepository.updateStatus(booking.id, 'EXPIRED');
      slotRepository.releaseSlot(booking.pumpId, booking.date, booking.timeSlot);
      eventBus.emit('booking.expired', { booking });
      expiredCount++;
    }
  }

  if (expiredCount > 0) {
    log.info(`Expired ${expiredCount} stale booking(s)`);
  }
}
