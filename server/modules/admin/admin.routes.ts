// server/modules/admin/admin.routes.ts
import { Router } from 'express';
import { adminController } from './admin.controller';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.get('/metrics', authenticate, authorize('admin'), adminController.getMetrics);
router.get('/pumps/pending', authenticate, authorize('admin'), adminController.getPendingPumps);
router.get('/users', authenticate, authorize('admin'), adminController.getUsers);

export default router;
