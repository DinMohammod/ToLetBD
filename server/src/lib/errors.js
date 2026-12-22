import { ERROR_CODES } from '@pp/shared';

/** An error that is safe to show to the client: status, stable code and message. */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message, details);
export const unauthenticated = (message = 'Please sign in', code = ERROR_CODES.UNAUTHENTICATED) =>
  new AppError(401, code, message);
export const forbidden = (
  message = 'You do not have permission to do this',
  code = ERROR_CODES.FORBIDDEN,
) => new AppError(403, code, message);
export const notFound = (message = 'Not found') =>
  new AppError(404, ERROR_CODES.NOT_FOUND, message);
export const conflict = (message) => new AppError(409, ERROR_CODES.CONFLICT, message);
export const tooManyRequests = (message, code = ERROR_CODES.RATE_LIMITED) =>
  new AppError(429, code, message);
