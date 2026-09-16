// server/modules/bookings/booking.routes.ts
import { Router } from 'express';
import { bookingController } from './booking.controller';
import { authenticate, authorize } from '../../middleware/auth';
import { bookingLimiter } from '../../middleware/rateLimiter';

const router = Router();

router.get('/', authenticate, bookingController.list);
router.get('/queue/:pumpId', authenticate, authorize('attendant', 'owner', 'admin'), bookingController.queue);
router.get('/:id', authenticate, bookingController.getById);
router.post('/', authenticate, bookingLimiter, bookingController.create);
router.post('/verify', authenticate, authorize('attendant', 'owner', 'admin'), bookingController.verify);
router.patch('/:id/status', authenticate, authorize('attendant', 'owner', 'admin'), bookingController.updateStatus);
router.post('/:id/complete', authenticate, authorize('attendant', 'owner', 'admin'), bookingController.complete);
router.post('/:id/cancel', authenticate, bookingController.cancel);

export default router;
