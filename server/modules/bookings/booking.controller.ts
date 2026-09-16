// server/modules/bookings/booking.controller.ts
import { Request, Response, NextFunction } from 'express';
import { bookingService } from './booking.service';

export const bookingController = {
  list(req: Request, res: Response, next: NextFunction) {
    try {
      const customerId = req.query.customerId as string || req.user?.userId;
      // Admins/owners see all bookings, customers see their own
      const bookings = req.user?.role === 'admin' || req.user?.role === 'owner'
        ? bookingService.listBookings()
        : bookingService.listBookings(customerId);
      res.json(bookings);
    } catch (err) { next(err); }
  },

  getById(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(bookingService.getBookingById(req.params.id));
    } catch (err) { next(err); }
  },

  create(req: Request, res: Response, next: NextFunction) {
    try {
      const booking = bookingService.createBooking({
        ...req.body,
        customerId: req.user?.userId,
        customerName: req.body.customerName || req.user?.name,
      });
      res.status(201).json(booking);
    } catch (err) { next(err); }
  },

  verify(req: Request, res: Response, next: NextFunction) {
    try {
      const { qrText, currentStationId } = req.body;
      res.json(bookingService.verifyQR(qrText, currentStationId));
    } catch (err) { next(err); }
  },

  updateStatus(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(bookingService.updateStatus(req.params.id, req.body.status));
    } catch (err) { next(err); }
  },

  complete(req: Request, res: Response, next: NextFunction) {
    try {
      const { actualAmount, attendantName } = req.body;
      res.json(bookingService.completeFueling(req.params.id, actualAmount, attendantName));
    } catch (err) { next(err); }
  },

  cancel(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(bookingService.cancelBooking(req.params.id));
    } catch (err) { next(err); }
  },

  queue(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(bookingService.getQueueForPump(req.params.pumpId));
    } catch (err) { next(err); }
  },
};
