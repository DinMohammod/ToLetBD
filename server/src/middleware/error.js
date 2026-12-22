import { ERROR_CODES } from '@pp/shared';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, ERROR_CODES.NOT_FOUND, `Route not found: ${req.method} ${req.path}`));
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Invalid JSON body' } });
  }
  if (err?.type === 'entity.too.large') {
    return res
      .status(413)
      .json({ error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Request body too large' } });
  }
  // Unexpected: log full error server-side, return a generic message (no stack traces to clients).
  logger.error({ err, requestId: req.id }, 'Unhandled error');
  return res.status(500).json({
    error: { code: ERROR_CODES.INTERNAL_ERROR, message: 'Something went wrong', requestId: req.id },
  });
}
