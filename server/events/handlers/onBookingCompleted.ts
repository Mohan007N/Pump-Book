// server/events/handlers/onBookingCompleted.ts
import { eventBus } from '../eventBus';
import { notificationService } from '../../modules/notifications/notification.service';
import { wsBroadcast } from '../../websocket/channels';
import { createLogger } from '../../utils/logger';

const log = createLogger('Event:BookingCompleted');

export function registerBookingCompletedHandler() {
  eventBus.on('booking.completed', (data) => {
    const { booking, refundAmount } = data;

    try {
      const message = refundAmount > 0
        ? `Refueled ₹${booking.actualAmount} of ${booking.fuelType}. Refund of ₹${refundAmount} credited back to your account.`
        : `Refueled ₹${booking.actualAmount} of ${booking.fuelType}. Digital receipt generated.`;

      notificationService.createNotification({
        userId: booking.customerId,
        title: 'Fueling Completed & Receipt Ready',
        message,
        type: 'payment',
        bookingId: booking.id,
      });
    } catch (err) {
      log.error('Failed to create completion notification', { error: (err as Error).message });
    }

    try {
      wsBroadcast(`booking:${booking.id}`, {
        type: 'BOOKING_COMPLETED',
        bookingId: booking.id,
        actualAmount: booking.actualAmount,
        refundAmount,
      });

      wsBroadcast(`queue:${booking.pumpId}`, {
        type: 'QUEUE_UPDATED',
        pumpId: booking.pumpId,
      });
    } catch (err) {
      log.error('Failed to broadcast completion event', { error: (err as Error).message });
    }

    log.info('Handled booking.completed', { bookingId: booking.id, refundAmount });
  });
}
