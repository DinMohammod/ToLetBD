import rateLimit from 'express-rate-limit';
import { ERROR_CODES } from '@pp/shared';

const handler = (_req, res) =>
  res.status(429).json({
    error: {
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests. Please wait and try again.',
    },
  });

const common = { standardHeaders: 'draft-7', legacyHeaders: false, handler };

/** Applies to every API route. */
export const apiLimiter = (opts = {}) =>
  rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 300, ...opts });

/** Off only when the app was built with rateLimits: false (tests that send many requests). */
const skipWhenDisabled = (req) => req.app?.locals?.rateLimits === false;
/** The signed-in account (routes using this run after requireAuth). */
const byAccount = (req) => `user:${req.user?._id}`;

/**
 * Changing the sign-in mobile number sends an SMS to a number the caller chooses, so it is limited
 * per IP and per account. These counters are per server process; the lasting per-account daily
 * caps are checked in the database (see users.routes.js).
 */
export const phoneCodeIpLimiter = (opts = {}) =>
  rateLimit({ ...common, windowMs: 60 * 60 * 1000, limit: 10, skip: skipWhenDisabled, ...opts });
export const phoneCodeAccountLimiter = (opts = {}) =>
  rateLimit({
    ...common,
    windowMs: 60 * 60 * 1000,
    limit: 5,
    keyGenerator: byAccount,
    skip: skipWhenDisabled,
    ...opts,
  });
/** Confirming the code: slows down guessing. */
export const phoneConfirmLimiter = (opts = {}) =>
  rateLimit({
    ...common,
    windowMs: 15 * 60 * 1000,
    limit: 10,
    keyGenerator: byAccount,
    skip: skipWhenDisabled,
    ...opts,
  });

/** Stricter limit for login, register, OTP and password-reset endpoints (per IP). */
export const authLimiter = (opts = {}) =>
  rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 30, ...opts });

/**
 * Endpoints that send a code by email (sign-up, resend, forgot password): limited per IP on top of
 * the per-address cooldown and hourly cap in the verification service. Kept generous because many
 * mobile users in Bangladesh share one carrier IP.
 */
export const codeSendLimiter = (opts = {}) =>
  rateLimit({ ...common, windowMs: 60 * 60 * 1000, limit: 20, ...opts });
