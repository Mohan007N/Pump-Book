// server/modules/settlements/settlement.routes.ts
import { Router } from 'express';
import { settlementController } from './settlement.controller';
import { authenticate, authorize } from '../../middleware/auth';

const router = Router();

router.get('/', authenticate, authorize('owner', 'admin'), settlementController.list);

export default router;
