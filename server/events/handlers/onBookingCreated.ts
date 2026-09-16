// server/events/handlers/onBookingCreated.ts
import { eventBus } from '../eventBus';
import { notificationService } from '../../modules/notifications/notification.service';
import { wsBroadcast } from '../../websocket/channels';
import { createLogger } from '../../utils/logger';

const log = createLogger('Event:BookingCreated');

export function registerBookingCreatedHandler() {
  eventBus.on('booking.created', (data) => {
    const { booking } = data;

    // Create notification for the customer
    try {
      notificationService.createNotification({
        userId: booking.customerId,
        title: 'Slot Reserved!',
        message: `Your fuel slot at ${booking.pumpName} for ${booking.timeSlot} on ${booking.date} is confirmed.`,
        type: 'booking',
        bookingId: booking.id,
      });
    } catch (err) {
      log.error('Failed to create booking notification', { error: (err as Error).message });
    }

    // Broadcast slot update via WebSocket
    try {
      wsBroadcast(`slots:${booking.pumpId}`, {
        type: 'SLOT_UPDATED',
        pumpId: booking.pumpId,
        date: booking.date,
        timeSlot: booking.timeSlot,
      });

      wsBroadcast(`queue:${booking.pumpId}`, {
        type: 'QUEUE_UPDATED',
        pumpId: booking.pumpId,
        booking: { id: booking.id, customerName: booking.customerName, timeSlot: booking.timeSlot, status: booking.bookingStatus },
      });
    } catch (err) {
      log.error('Failed to broadcast WebSocket event', { error: (err as Error).message });
    }

    log.info('Handled booking.created', { bookingId: booking.id });
  });
}
