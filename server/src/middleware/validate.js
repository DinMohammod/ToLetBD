import { ERROR_CODES } from '@pp/shared';
import { AppError } from '../lib/errors.js';

function toDetails(error) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

/**
 * Validates req.body / req.query / req.params with Zod schemas and replaces them with the parsed values.
 * Express 5 makes req.query a getter, so parsed query values are stored on req.validated.query.
 */
export const validate =
  ({ body, query, params } = {}) =>
  (req, _res, next) => {
    req.validated = req.validated || {};
    for (const [key, schema] of Object.entries({ body, query, params })) {
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (!result.success) {
        return next(
          new AppError(
            400,
            ERROR_CODES.VALIDATION_ERROR,
            'Please check the highlighted fields',
            toDetails(result.error),
          ),
        );
      }
      req.validated[key] = result.data;
      if (key === 'body') req.body = result.data;
    }
    next();
  };
