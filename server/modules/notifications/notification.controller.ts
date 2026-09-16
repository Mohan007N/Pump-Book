// server/modules/notifications/notification.controller.ts
import { Request, Response, NextFunction } from 'express';
import { notificationService } from './notification.service';

export const notificationController = {
  list(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(notificationService.listNotifications(req.user?.userId));
    } catch (err) { next(err); }
  },

  markRead(req: Request, res: Response, next: NextFunction) {
    try {
      notificationService.markAsRead(req.params.id);
      res.json({ message: 'Notification marked as read' });
    } catch (err) { next(err); }
  },

  markAllRead(req: Request, res: Response, next: NextFunction) {
    try {
      notificationService.markAllAsRead(req.user?.userId);
      res.json({ message: 'All notifications marked as read' });
    } catch (err) { next(err); }
  },

  unreadCount(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ count: notificationService.unreadCount(req.user?.userId) });
    } catch (err) { next(err); }
  },
};
