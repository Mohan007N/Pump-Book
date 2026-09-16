// server/database/repositories/notification.repository.ts
import { getDb } from '../connection';

export const notificationRepository = {
  findAll(userId?: string): any[] {
    if (userId) {
      return getDb().prepare(
        "SELECT * FROM notifications WHERE userId = ? OR userId IS NULL ORDER BY timestamp DESC"
      ).all(userId) as any[];
    }
    return getDb().prepare('SELECT * FROM notifications ORDER BY timestamp DESC').all() as any[];
  },

  findById(id: string): any | null {
    return getDb().prepare('SELECT * FROM notifications WHERE id = ?').get(id) as any;
  },

  create(n: any): any {
    getDb().prepare(`
      INSERT INTO notifications (id, userId, title, message, timestamp, read, type, bookingId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      n.id, n.userId || null, n.title, n.message,
      n.timestamp, n.read ? 1 : 0, n.type, n.bookingId || null
    );
    return { ...n, read: Boolean(n.read) };
  },

  markAsRead(id: string): boolean {
    return getDb().prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(id).changes > 0;
  },

  markAllAsRead(userId?: string): boolean {
    if (userId) {
      return getDb().prepare("UPDATE notifications SET read = 1 WHERE userId = ? OR userId IS NULL").run(userId).changes > 0;
    }
    return getDb().prepare('UPDATE notifications SET read = 1').run().changes > 0;
  },

  unreadCount(userId?: string): number {
    if (userId) {
      return (getDb().prepare("SELECT COUNT(*) as count FROM notifications WHERE read = 0 AND (userId = ? OR userId IS NULL)").get(userId) as { count: number }).count;
    }
    return (getDb().prepare('SELECT COUNT(*) as count FROM notifications WHERE read = 0').get() as { count: number }).count;
  },
};
