// server/modules/notifications/notification.routes.ts
import { Router } from 'express';
import { notificationController } from './notification.controller';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.get('/', authenticate, notificationController.list);
router.get('/unread-count', authenticate, notificationController.unreadCount);
router.patch('/:id/read', authenticate, notificationController.markRead);
router.post('/read-all', authenticate, notificationController.markAllRead);

export default router;
