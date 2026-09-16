// server/modules/staff/staff.routes.ts
import { Router } from 'express';
import { staffController } from './staff.controller';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.get('/', authenticate, staffController.list);
router.post('/', authenticate, authorize('owner', 'admin'), staffController.add);
router.delete('/:id', authenticate, authorize('owner', 'admin'), staffController.remove);

export default router;
