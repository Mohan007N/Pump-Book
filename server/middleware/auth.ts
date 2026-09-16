// server/middleware/auth.ts — JWT verification + RBAC guard
import { Request, Response, NextFunction } from 'express';
import { authService, TokenPayload } from '../modules/auth/auth.service';
import { UnauthorizedError, ForbiddenError } from '../utils/errors';
import { config } from '../config';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

/**
 * Require valid JWT. Attaches user payload to req.user.
 * In demo mode, allows requests without token (uses demo customer).
 */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;

  if (header && header.startsWith('Bearer ')) {
    try {
      const token = header.slice(7);
      req.user = authService.verifyAccessToken(token);
      return next();
    } catch {
      // Fall through to demo mode check
    }
  }

  // Demo mode: allow unauthenticated requests with default customer user
  if (config.DEMO_MODE) {
    req.user = {
      userId: 'user-customer-demo',
      email: 'customer@fuelslot.in',
      role: 'customer',
      name: 'Mohan K.',
    };
    return next();
  }

  next(new UnauthorizedError('Authentication required. Provide Bearer token.'));
}

/**
 * Optional auth — tries to extract user but doesn't reject if missing.
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const token = header.slice(7);
      req.user = authService.verifyAccessToken(token);
    } catch {
      // Ignore invalid tokens
    }
  } else if (config.DEMO_MODE) {
    req.user = {
      userId: 'user-customer-demo',
      email: 'customer@fuelslot.in',
      role: 'customer',
      name: 'Mohan K.',
    };
  }
  next();
}

/**
 * RBAC guard — restricts access to specified roles.
 * Must be used after authenticate middleware.
 */
export function authorize(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return next(new ForbiddenError(`Access restricted to roles: ${roles.join(', ')}`));
    }
    next();
  };
}
