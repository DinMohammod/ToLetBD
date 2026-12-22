import crypto from 'node:crypto';
import { ERROR_CODES, USER_STATUS } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { hmac, randomToken } from '../../lib/crypto.js';
import { unauthenticated } from '../../lib/errors.js';
import { requestContext } from '../../lib/request.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { User } from '../users/user.model.js';
import { RefreshToken } from './refreshToken.model.js';
import { signAccessToken } from './tokens.js';

/**
 * Two browser tabs can refresh at the same moment with the same cookie. A token rotated this recently is
 * refused, but not treated as theft; the losing tab retries with the new cookie the winner received.
 */
export const ROTATION_GRACE_MS = 15 * 1000;

const hashRefresh = (raw) => hmac(getEnv().JWT_ACCESS_SECRET, `refresh:${raw}`);

async function storeRefreshToken(userId, familyId, req) {
  const raw = randomToken(48);
  const ctx = requestContext(req);
  await RefreshToken.create({
    userId,
    familyId,
    tokenHash: hashRefresh(raw),
    expiresAt: new Date(Date.now() + getEnv().REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    ipHash: ctx.ipHash,
    userAgent: ctx.userAgent,
  });
  return raw;
}

/** Starts a new login session: access token (returned in JSON) + refresh token (httpOnly cookie). */
export async function createSession(user, req) {
  const refreshToken = await storeRefreshToken(user._id, crypto.randomUUID(), req);
  return { accessToken: signAccessToken(user), refreshToken, user };
}

/** Rotates a refresh token. Reusing an old token revokes every token in that session family. */
export async function rotateSession(rawToken, req) {
  const invalid = () =>
    unauthenticated('Your session has ended. Please sign in again.', ERROR_CODES.TOKEN_INVALID);
  if (!rawToken) throw invalid();

  const record = await RefreshToken.findOne({ tokenHash: hashRefresh(rawToken) });
  if (!record) throw invalid();

  if (record.revokedAt) {
    const concurrent =
      record.revokedReason === 'rotated' &&
      Date.now() - record.revokedAt.getTime() < ROTATION_GRACE_MS;
    if (concurrent) throw invalid();
    await RefreshToken.updateMany(
      { familyId: record.familyId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: 'reuse_detected' } },
    );
    await audit(req, {
      actorId: record.userId,
      action: AUDIT_ACTIONS.REFRESH_REUSE,
      targetType: 'session',
      targetId: record.familyId,
    });
    throw invalid();
  }
  if (record.expiresAt.getTime() < Date.now()) throw invalid();

  const user = await User.findById(record.userId);
  if (!user || user.status !== USER_STATUS.ACTIVE) throw invalid();

  // Atomic: if two refreshes race, only one wins; the loser is refused and retries with the new cookie.
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'rotated' } },
  );
  if (!claimed) throw invalid();

  const refreshToken = await storeRefreshToken(user._id, record.familyId, req);
  return { accessToken: signAccessToken(user), refreshToken, user };
}

export async function revokeRefreshToken(rawToken, reason = 'logout') {
  if (!rawToken) return null;
  return RefreshToken.findOneAndUpdate(
    { tokenHash: hashRefresh(rawToken), revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}

export async function revokeAllSessions(userId, reason) {
  await RefreshToken.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}
