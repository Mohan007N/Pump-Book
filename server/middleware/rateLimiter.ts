// server/middleware/rateLimiter.ts — In-memory sliding window rate limiter
import { Request, Response, NextFunction } from 'express';
import { RateLimitError } from '../utils/errors';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, RateLimitEntry>>();

function getStore(name: string): Map<string, RateLimitEntry> {
  if (!stores.has(name)) stores.set(name, new Map());
  return stores.get(name)!;
}

function createLimiter(name: string, windowMs: number, maxRequests: number) {
  const store = getStore(name);

  // Cleanup expired entries every 5 minutes
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (entry.resetAt < now) store.delete(key);
    }
  }, 5 * 60_000);

  return (req: Request, _res: Response, next: NextFunction) => {
    const key = (req as any).user?.userId || req.ip || 'unknown';
    const now = Date.now();
    const entry = store.get(key);

    if (!entry || entry.resetAt < now) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count++;
    if (entry.count > maxRequests) {
      return next(new RateLimitError(entry.resetAt - now));
    }
    next();
  };
}

// Pre-configured limiters
export const generalLimiter = createLimiter('general', 60_000, 100);
export const authLimiter = createLimiter('auth', 60_000, 10);
export const bookingLimiter = createLimiter('booking', 60_000, 30);
