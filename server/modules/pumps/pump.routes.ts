// server/modules/pumps/pump.routes.ts
import { Router } from 'express';
import { pumpController } from './pump.controller';
import { authenticate, authorize, optionalAuth } from '../../middleware/auth';

const router = Router();

router.get('/', optionalAuth, pumpController.list);
router.get('/search', optionalAuth, pumpController.search);
router.get('/:id', optionalAuth, pumpController.getById);
router.post('/', authenticate, authorize('owner', 'admin'), pumpController.register);
router.patch('/:id/status', authenticate, authorize('admin'), pumpController.updateStatus);

export default router;
