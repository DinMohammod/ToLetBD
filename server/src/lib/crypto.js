import crypto from 'node:crypto';

export const randomToken = (bytes = 48) => crypto.randomBytes(bytes).toString('base64url');

/** Keyed hash for values we must look up but never store in plain form (OTP codes, refresh tokens). */
export const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest('hex');

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function timingSafeEqualHex(a, b) {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Uniformly random numeric code of the given length (no modulo bias). */
export function randomNumericCode(length) {
  let code = '';
  for (let i = 0; i < length; i += 1) code += crypto.randomInt(0, 10).toString();
  return code;
}
