// server/middleware/errorHandler.ts — Global Express error handler
import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';
import { createLogger } from '../utils/logger';
import { config } from '../config';

const log = createLogger('ErrorHandler');

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction) {
  // Handle our custom AppError hierarchy
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(('fields' in err) ? { fields: (err as any).fields } : {}),
      },
    });
    return;
  }

  // Handle unexpected errors
  log.error('Unhandled error', {
    message: err.message,
    stack: config.NODE_ENV === 'development' ? err.stack : undefined,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: config.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred',
    },
  });
}
