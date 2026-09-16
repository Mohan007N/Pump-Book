import { Router, Request, Response } from 'express';
import { notificationRepository } from '../db';

const router = Router();

// GET /api/notifications - list all notifications
router.get('/', (_req: Request, res: Response) => {
  try {
    const notifs = notificationRepository.findAll();
    res.json(notifs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/notifications/:id/read - mark single notification as read
router.patch('/:id/read', (req: Request, res: Response) => {
  try {
    const success = notificationRepository.markAsRead(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ message: 'Notification marked as read' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/notifications/read-all - mark all as read
router.post('/read-all', (_req: Request, res: Response) => {
  try {
    notificationRepository.markAllAsRead();
    res.json({ message: 'All notifications marked as read' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
