import { Router, Request, Response } from 'express';
import { bookingRepository, notificationRepository } from '../db';
import { Booking } from '../../src/types';

const router = Router();

// GET /api/bookings - list all bookings
router.get('/', (_req: Request, res: Response) => {
  try {
    const bookings = bookingRepository.findAll();
    res.json(bookings);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/:id - get booking details
router.get('/:id', (req: Request, res: Response) => {
  try {
    const booking = bookingRepository.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    res.json(booking);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings - create new booking
router.post('/', (req: Request, res: Response) => {
  try {
    const {
      pump,
      date,
      timeSlot,
      fuelType,
      estimatedAmount,
      customerName,
      customerPhone,
      vehicleNumber,
      paymentMethod = 'UPI',
    } = req.body;

    if (!pump || !date || !timeSlot || !fuelType || !estimatedAmount) {
      return res.status(400).json({ error: 'Missing required booking fields' });
    }

    const fuelRate = pump.prices[fuelType] || 100.75;
    const estimatedLitres = Number((estimatedAmount / fuelRate).toFixed(2));
    const convenienceFee = 15;
    const totalPaid = estimatedAmount + convenienceFee;
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const bookingId = `FS-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}-${randomDigits}`;

    const newBooking: Booking = {
      id: bookingId,
      pumpId: pump.id,
      pumpName: pump.name,
      pumpBrand: pump.brand,
      pumpAddress: pump.address,
      customerId: 'cust-current',
      customerName: customerName || 'Mohan K.',
      customerPhone: customerPhone || '+91 98765 43210',
      vehicleNumber: vehicleNumber ? vehicleNumber.toUpperCase() : 'TN 09 BX 4589',
      date,
      timeSlot,
      fuelType,
      fuelRate,
      estimatedAmount,
      estimatedLitres,
      convenienceFee,
      totalPaid,
      paymentMethod,
      paymentStatus: 'PAID',
      bookingStatus: 'CONFIRMED',
      qrPayload: `FUELSLOT-PASS:${bookingId}:${pump.id}:${date}:${timeSlot}:${vehicleNumber}`,
      createdAt: `${dateStr}, ${timeStr}`,
      timeline: [
        { status: 'Booked', time: `${dateStr}, ${timeStr}`, completed: true, description: 'Slot window reserved & prepaid' },
        { status: 'Payment Confirmed', time: `${dateStr}, ${timeStr}`, completed: true, description: `Prepaid ₹${totalPaid} via ${paymentMethod}` },
        { status: 'QR Pass Generated', time: `${dateStr}, ${timeStr}`, completed: true, description: 'Boarding pass ready for forecourt scan' },
        { status: 'Arriving at Station', time: '—', completed: false, description: 'Estimated arrival in 15 mins' },
        { status: 'Fueling', time: '—', completed: false, description: 'Dispenser Bay 1 active' },
        { status: 'Completed', time: '—', completed: false, description: 'Meter reconciled & receipt issued' },
      ],
    };

    const saved = bookingRepository.create(newBooking);

    // Notify
    notificationRepository.create({
      id: `notif-${Date.now()}`,
      title: 'Slot Reserved!',
      message: `Your fuel slot at ${pump.name} for ${timeSlot} on ${date} is confirmed.`,
      timestamp: 'Just now',
      read: false,
      type: 'booking',
      bookingId,
    });

    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings/verify - verify QR payload for attendants
router.post('/verify', (req: Request, res: Response) => {
  try {
    const { qrText, currentStationId } = req.body;
    if (!qrText) {
      return res.status(400).json({ error: 'qrText is required' });
    }

    const clean = qrText.trim();
    let booking: Booking | null = null;

    if (clean.startsWith('FUELSLOT-PASS:')) {
      const parts = clean.split(':');
      const bookingId = parts[1];
      booking = bookingRepository.findById(bookingId);
    } else {
      booking = bookingRepository.findById(clean);
    }

    if (!booking) {
      return res.status(404).json({
        verified: false,
        reason: 'NOT_FOUND',
        message: 'Invalid QR pass. No booking found in system.',
      });
    }

    if (currentStationId && booking.pumpId !== currentStationId) {
      return res.json({
        verified: false,
        reason: 'WRONG_STATION',
        message: `This pass is booked for ${booking.pumpName}, not this station.`,
        booking,
      });
    }

    if (booking.bookingStatus === 'COMPLETED') {
      return res.json({
        verified: false,
        reason: 'ALREADY_SERVED',
        message: 'This slot pass has already been fulfilled.',
        booking,
      });
    }

    if (booking.bookingStatus === 'CANCELLED' || booking.bookingStatus === 'EXPIRED') {
      return res.json({
        verified: false,
        reason: 'INACTIVE',
        message: `This pass is marked as ${booking.bookingStatus}.`,
        booking,
      });
    }

    // Pass is valid!
    res.json({
      verified: true,
      reason: 'VALID',
      message: 'Verified successfully. Proceed to express dispenser bay.',
      booking,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/bookings/:id/status - update booking status
router.patch('/:id/status', (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    const updated = bookingRepository.updateStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings/:id/complete - complete fueling with meter reconciliation
router.post('/:id/complete', (req: Request, res: Response) => {
  try {
    const { actualAmount, attendantName = 'Ramesh Babu (Attendant)' } = req.body;
    const booking = bookingRepository.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const actual = Number(actualAmount) || booking.estimatedAmount;
    const fuelRate = booking.fuelRate || 100.75;
    const actualLitres = Number((actual / fuelRate).toFixed(2));
    const refundAmount = Math.max(0, booking.estimatedAmount - actual);
    const now = new Date();
    const completedAt = `${now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}, ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

    const updated = bookingRepository.updateStatus(req.params.id, 'COMPLETED', {
      actualAmount: actual,
      actualLitres,
      refundAmount,
      completedAt,
      attendantName,
    });

    // Create completion notification
    notificationRepository.create({
      id: `notif-${Date.now()}`,
      title: 'Fueling Completed & Receipt Ready',
      message: refundAmount > 0
        ? `Refueled ₹${actual} of ${booking.fuelType}. Refund of ₹${refundAmount} credited back to your account.`
        : `Refueled ₹${actual} of ${booking.fuelType}. Digital receipt generated.`,
      timestamp: 'Just now',
      read: false,
      type: 'payment',
      bookingId: booking.id,
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
