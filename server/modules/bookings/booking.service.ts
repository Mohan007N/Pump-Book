// server/modules/bookings/booking.service.ts
import { bookingRepository } from '../../database/repositories/booking.repository';
import { slotRepository } from '../../database/repositories/slot.repository';
import { notificationRepository } from '../../database/repositories/notification.repository';
import { NotFoundError, ConflictError, ValidationError } from '../../utils/errors';
import { generateBookingId, generateId, formatDateTime } from '../../utils/helpers';
import { eventBus } from '../../events/eventBus';
import { createLogger } from '../../utils/logger';

const log = createLogger('BookingService');

export const bookingService = {
  listBookings(customerId?: string) {
    if (customerId) return bookingRepository.findByCustomerId(customerId);
    return bookingRepository.findAll();
  },

  getBookingById(id: string) {
    const booking = bookingRepository.findById(id);
    if (!booking) throw new NotFoundError('Booking', id);
    return booking;
  },

  getQueueForPump(pumpId: string) {
    return bookingRepository.findActiveByPump(pumpId);
  },

  createBooking(params: {
    pump: any;
    date: string;
    timeSlot: string;
    fuelType: string;
    estimatedAmount: number;
    customerName?: string;
    customerPhone?: string;
    vehicleNumber?: string;
    paymentMethod?: string;
    customerId?: string;
  }) {
    const { pump, date, timeSlot, fuelType, estimatedAmount } = params;

    if (!pump || !date || !timeSlot || !fuelType || !estimatedAmount) {
      throw new ValidationError('Missing required booking fields');
    }

    // Attempt optimistic slot lock
    const slot = slotRepository.findSlot(pump.id, date, timeSlot);
    if (slot) {
      const locked = slotRepository.lockSlot(pump.id, date, timeSlot, slot.version);
      if (!locked) {
        throw new ConflictError('This slot is no longer available. Please choose another time.');
      }
    }

    const fuelRate = pump.prices?.[fuelType] || 100.75;
    const estimatedLitres = Number((estimatedAmount / fuelRate).toFixed(2));
    const convenienceFee = 15;
    const totalPaid = estimatedAmount + convenienceFee;
    const now = new Date();
    const dateTimeStr = formatDateTime(now);
    const bookingId = generateBookingId();
    const vehicleNumber = params.vehicleNumber?.toUpperCase() || 'TN 09 BX 4589';

    const newBooking = {
      id: bookingId,
      pumpId: pump.id,
      pumpName: pump.name,
      pumpBrand: pump.brand,
      pumpAddress: pump.address,
      customerId: params.customerId || 'cust-current',
      customerName: params.customerName || 'Mohan K.',
      customerPhone: params.customerPhone || '+91 98765 43210',
      vehicleNumber,
      date,
      timeSlot,
      fuelType,
      fuelRate,
      estimatedAmount,
      estimatedLitres,
      convenienceFee,
      totalPaid,
      paymentMethod: params.paymentMethod || 'UPI',
      paymentStatus: 'PAID',
      bookingStatus: 'CONFIRMED',
      qrPayload: `FUELSLOT-PASS:${bookingId}:${pump.id}:${date}:${timeSlot}:${vehicleNumber}`,
      createdAt: dateTimeStr,
      timeline: [
        { status: 'Booked', time: dateTimeStr, completed: true, description: 'Slot window reserved & prepaid' },
        { status: 'Payment Confirmed', time: dateTimeStr, completed: true, description: `Prepaid ₹${totalPaid} via ${params.paymentMethod || 'UPI'}` },
        { status: 'QR Pass Generated', time: dateTimeStr, completed: true, description: 'Boarding pass ready for forecourt scan' },
        { status: 'Arriving at Station', time: '—', completed: false, description: 'Estimated arrival in 15 mins' },
        { status: 'Fueling', time: '—', completed: false, description: 'Dispenser Bay 1 active' },
        { status: 'Completed', time: '—', completed: false, description: 'Meter reconciled & receipt issued' },
      ],
    };

    const saved = bookingRepository.create(newBooking);

    // Emit event for notification creation and WebSocket broadcast
    eventBus.emit('booking.created', { booking: saved, pumpId: pump.id });

    log.info('Booking created', { bookingId, pumpId: pump.id, amount: totalPaid });
    return saved;
  },

  verifyQR(qrText: string, currentStationId?: string) {
    const clean = qrText.trim();
    let booking: any = null;

    if (clean.startsWith('FUELSLOT-PASS:')) {
      const parts = clean.split(':');
      booking = bookingRepository.findById(parts[1]);
    } else {
      booking = bookingRepository.findById(clean);
    }

    if (!booking) {
      return { verified: false, reason: 'NOT_FOUND', message: 'Invalid QR pass. No booking found in system.' };
    }
    if (currentStationId && booking.pumpId !== currentStationId) {
      return { verified: false, reason: 'WRONG_STATION', message: `This pass is booked for ${booking.pumpName}, not this station.`, booking };
    }
    if (booking.bookingStatus === 'COMPLETED') {
      return { verified: false, reason: 'ALREADY_SERVED', message: 'This slot pass has already been fulfilled.', booking };
    }
    if (booking.bookingStatus === 'CANCELLED' || booking.bookingStatus === 'EXPIRED') {
      return { verified: false, reason: 'INACTIVE', message: `This pass is marked as ${booking.bookingStatus}.`, booking };
    }

    return { verified: true, reason: 'VALID', message: 'Verified successfully. Proceed to express dispenser bay.', booking };
  },

  updateStatus(id: string, status: string) {
    const updated = bookingRepository.updateStatus(id, status);
    if (!updated) throw new NotFoundError('Booking', id);
    eventBus.emit('booking.statusChanged', { booking: updated, status });
    return updated;
  },

  completeFueling(id: string, actualAmount: number, attendantName?: string) {
    const booking = bookingRepository.findById(id);
    if (!booking) throw new NotFoundError('Booking', id);

    const actual = Number(actualAmount) || booking.estimatedAmount;
    const fuelRate = booking.fuelRate || 100.75;
    const actualLitres = Number((actual / fuelRate).toFixed(2));
    const refundAmount = Math.max(0, booking.estimatedAmount - actual);
    const completedAt = formatDateTime();

    const updated = bookingRepository.updateStatus(id, 'COMPLETED', {
      actualAmount: actual,
      actualLitres,
      refundAmount,
      completedAt,
      attendantName: attendantName || 'Ramesh Babu (Attendant)',
      paymentStatus: refundAmount > 0 ? 'REFUNDED' : 'PAID',
    });

    eventBus.emit('booking.completed', { booking: updated, refundAmount });
    log.info('Fueling completed', { bookingId: id, actual, refundAmount });
    return updated;
  },

  cancelBooking(id: string) {
    const booking = bookingRepository.findById(id);
    if (!booking) throw new NotFoundError('Booking', id);
    if (booking.bookingStatus === 'COMPLETED') {
      throw new ConflictError('Cannot cancel a completed booking');
    }

    const updated = bookingRepository.updateStatus(id, 'CANCELLED', {
      paymentStatus: 'REFUNDED',
      refundAmount: booking.totalPaid,
    });

    // Release slot
    slotRepository.releaseSlot(booking.pumpId, booking.date, booking.timeSlot);
    eventBus.emit('booking.cancelled', { booking: updated });

    log.info('Booking cancelled', { bookingId: id });
    return updated;
  },
};
