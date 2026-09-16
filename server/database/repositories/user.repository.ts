// server/database/repositories/user.repository.ts
import { getDb } from '../connection';

export interface UserRow {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  passwordHash: string;
  role: string;
  pumpId: string | null;
  avatarUrl: string | null;
  isActive: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export const userRepository = {
  findByEmail(email: string): UserRow | null {
    return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | null;
  },

  findById(id: string): UserRow | null {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | null;
  },

  findByPhone(phone: string): UserRow | null {
    return getDb().prepare('SELECT * FROM users WHERE phone = ?').get(phone) as UserRow | null;
  },

  create(user: Omit<UserRow, 'isActive' | 'createdAt' | 'lastLoginAt'>): UserRow {
    getDb().prepare(`
      INSERT INTO users (id, name, email, phone, passwordHash, role, pumpId, avatarUrl)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.name, user.email, user.phone, user.passwordHash, user.role, user.pumpId, user.avatarUrl);
    return this.findById(user.id)!;
  },

  updateLastLogin(id: string): void {
    getDb().prepare("UPDATE users SET lastLoginAt = datetime('now') WHERE id = ?").run(id);
  },

  findAll(): UserRow[] {
    return getDb().prepare('SELECT * FROM users ORDER BY createdAt DESC').all() as UserRow[];
  },

  countByRole(): Record<string, number> {
    const rows = getDb().prepare('SELECT role, COUNT(*) as count FROM users GROUP BY role').all() as { role: string; count: number }[];
    return Object.fromEntries(rows.map(r => [r.role, r.count]));
  },
};

// Refresh token operations
export const refreshTokenRepository = {
  create(id: string, userId: string, token: string, expiresAt: string): void {
    getDb().prepare(`
      INSERT INTO refresh_tokens (id, userId, token, expiresAt)
      VALUES (?, ?, ?, ?)
    `).run(id, userId, token, expiresAt);
  },

  findByToken(token: string): { id: string; userId: string; token: string; expiresAt: string } | null {
    return getDb().prepare('SELECT * FROM refresh_tokens WHERE token = ?').get(token) as any;
  },

  deleteByUserId(userId: string): void {
    getDb().prepare('DELETE FROM refresh_tokens WHERE userId = ?').run(userId);
  },

  deleteByToken(token: string): void {
    getDb().prepare('DELETE FROM refresh_tokens WHERE token = ?').run(token);
  },

  cleanupExpired(): void {
    getDb().prepare("DELETE FROM refresh_tokens WHERE expiresAt < datetime('now')").run();
  },
};
