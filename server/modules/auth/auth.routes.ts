// server/modules/auth/auth.routes.ts
import { Router } from 'express';
import { authController } from './auth.controller';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/refresh', authController.refresh);
router.post('/demo-login', authController.demoLogin);
router.get('/me', authenticate, authController.me);

export default router;
