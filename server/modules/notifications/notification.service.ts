// server/modules/notifications/notification.service.ts
import { notificationRepository } from '../../database/repositories/notification.repository';
import { generateId } from '../../utils/helpers';

export const notificationService = {
  listNotifications(userId?: string) {
    const notifs = notificationRepository.findAll(userId);
    return notifs.map((n: any) => ({ ...n, read: Boolean(n.read) }));
  },

  createNotification(data: { userId?: string; title: string; message: string; type: string; bookingId?: string }) {
    return notificationRepository.create({
      id: generateId('notif'),
      userId: data.userId || null,
      title: data.title,
      message: data.message,
      timestamp: new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }),
      read: false,
      type: data.type || 'system',
      bookingId: data.bookingId || null,
    });
  },

  markAsRead(id: string) {
    return notificationRepository.markAsRead(id);
  },

  markAllAsRead(userId?: string) {
    return notificationRepository.markAllAsRead(userId);
  },

  unreadCount(userId?: string) {
    return notificationRepository.unreadCount(userId);
  },
};
