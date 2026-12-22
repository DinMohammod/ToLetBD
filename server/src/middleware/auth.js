import { ERROR_CODES, USER_STATUS } from '@pp/shared';
import { forbidden, unauthenticated } from '../lib/errors.js';
import { SEEKER_ONLY_MESSAGES, isSeekerAccount, seekerOnly } from '../lib/roles.js';

export { SEEKER_ONLY_MESSAGES };
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { User } from '../modules/users/user.model.js';

/**
 * Optional auth: no Bearer token means an anonymous request. A token that is expired or revoked gets
 * 401 (TOKEN_INVALID), not a silent guest view: otherwise a signed-in user whose 15-minute token ran out
 * would see a paid listing as locked, and the client would never know to refresh. The client refreshes
 * and retries, or retries as a guest if the session really ended. A suspended account stays anonymous.
 */
export async function optionalAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next();
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return next(
      unauthenticated('Your session has expired. Please sign in again.', ERROR_CODES.TOKEN_INVALID),
    );
  }
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) {
    return next(
      unauthenticated('Your session has ended. Please sign in again.', ERROR_CODES.TOKEN_INVALID),
    );
  }
  if (user.status === USER_STATUS.ACTIVE) req.user = user;
  next();
}

/** Requires a valid access token. Loads the user on every request so suspensions, role changes and
 * password changes (tokenVersion) take effect immediately rather than when the token expires.
 */
export async function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthenticated());

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return next(
      unauthenticated('Your session has expired. Please sign in again.', ERROR_CODES.TOKEN_INVALID),
    );
  }

  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) {
    return next(
      unauthenticated('Your session has ended. Please sign in again.', ERROR_CODES.TOKEN_INVALID),
    );
  }
  if (user.status !== USER_STATUS.ACTIVE) {
    return next(forbidden('This account is suspended', ERROR_CODES.ACCOUNT_SUSPENDED));
  }
  req.user = user;
  next();
}

/** Allows the request if the user holds at least one of the given roles. Always use after requireAuth. */
export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!roles.some((r) => req.user.roles.includes(r))) return next(forbidden());
    next();
  };

/** Route guard for seeker purchases (packs, contact unlocks). Use after requireAuth. */
export const requireSeeker =
  (message = SEEKER_ONLY_MESSAGES.packs) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!isSeekerAccount(req.user)) return next(seekerOnly(message));
    next();
  };

/** For actions that need a verified phone (unlocks, visit requests, listings). */
export function requirePhoneVerified(req, _res, next) {
  if (!req.user?.phoneVerified) {
    return next(forbidden('Please verify your phone number first', ERROR_CODES.PHONE_NOT_VERIFIED));
  }
  next();
}
