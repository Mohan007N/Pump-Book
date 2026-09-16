// server/modules/slots/slot.routes.ts
import { Router } from 'express';
import { slotController } from './slot.controller';
import { optionalAuth, authenticate } from '../../middleware/auth';

const router = Router();

router.get('/:pumpId', optionalAuth, slotController.getAvailable);
router.post('/lock', authenticate, slotController.lock);

export default router;
