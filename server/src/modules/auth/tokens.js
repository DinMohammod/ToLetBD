import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';

const ISSUER = 'property-platform';

export function signAccessToken(user) {
  const env = getEnv();
  return jwt.sign({ roles: user.roles, tv: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user._id.toString(),
    expiresIn: env.ACCESS_TOKEN_TTL,
    issuer: ISSUER,
    audience: 'api',
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getEnv().JWT_ACCESS_SECRET, {
    issuer: ISSUER,
    audience: 'api',
    algorithms: ['HS256'],
  });
}

/** Short-lived token for the second login step (admin two-factor). typ: '2fa' | '2fa_setup' */
export function signChallengeToken(user, typ) {
  return jwt.sign({ typ, tv: user.tokenVersion }, getEnv().JWT_CHALLENGE_SECRET, {
    subject: user._id.toString(),
    expiresIn: '5m',
    issuer: ISSUER,
    audience: 'challenge',
    algorithm: 'HS256',
  });
}

export function verifyChallengeToken(token, typ) {
  const payload = jwt.verify(token, getEnv().JWT_CHALLENGE_SECRET, {
    issuer: ISSUER,
    audience: 'challenge',
    algorithms: ['HS256'],
  });
  if (payload.typ !== typ) throw new Error('Wrong challenge type');
  return payload;
}

export const REFRESH_COOKIE = 'pp_rt';

export function refreshCookieOptions() {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}
