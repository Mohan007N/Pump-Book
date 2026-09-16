// server/middleware/validator.ts — Lightweight request validation helpers
import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../utils/errors';

/**
 * Require specific fields in request body
 */
export function requireFields(...fields: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const missing: Record<string, string> = {};
    for (const field of fields) {
      if (req.body[field] === undefined || req.body[field] === null || req.body[field] === '') {
        missing[field] = `${field} is required`;
      }
    }
    if (Object.keys(missing).length > 0) {
      return next(new ValidationError('Missing required fields', missing));
    }
    next();
  };
}

/**
 * Validate email format
 */
export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Validate Indian phone number
 */
export function validatePhone(phone: string): boolean {
  return /^\+?91[\s-]?\d{5}[\s-]?\d{5}$/.test(phone.replace(/\s/g, ''));
}

/**
 * Sanitize and trim string fields in request body
 */
export function sanitizeBody(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    for (const key of Object.keys(req.body)) {
      if (typeof req.body[key] === 'string') {
        req.body[key] = req.body[key].trim();
      }
    }
  }
  next();
}
