import { randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import { ERROR_CODES, OTP_LENGTH } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { hmac, timingSafeEqualHex } from '../../lib/crypto.js';
import { AppError, tooManyRequests } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { sendCodeEmail } from '../../providers/mail/index.js';
import { getSmsProvider, smsUnavailable } from '../../providers/sms/index.js';
import { VerificationCode } from './verificationCode.model.js';

export const CODE_TTL_MINUTES = 10;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_CODES_PER_HOUR = 5;
export const MAX_ATTEMPTS = 5;

/** What a caller gets back after a send (also returned, unchanged, when nothing was sent). */
export const SENT_INFO = Object.freeze({
  expiresInSeconds: CODE_TTL_MINUTES * 60,
  cooldownSeconds: RESEND_COOLDOWN_SECONDS,
});

/**
 * Delivery channels. Each one only knows how to deliver a code; storage, expiry, attempt limits
 * and rate limits are shared. Adding SMS later means filling in the sms channel's message text and
 * configuring an SMS provider (see providers/sms) - no change to auth, schemas or routes.
 */
const CHANNELS = {
  email: {
    available: () => true,
    deliver: ({ target, name, code, purpose }) =>
      sendCodeEmail({ to: target, name, code, purpose, expiresInMinutes: CODE_TTL_MINUTES }),
  },
  sms: {
    available: () => getSmsProvider().enabled,
    deliver: ({ target, code }) =>
      getSmsProvider().send(
        target,
        `Your ToLetBD code is ${code}. It expires in ${CODE_TTL_MINUTES} minutes. Do not share it.`,
      ),
  },
};

const channelFor = (channel) => {
  const c = CHANNELS[channel];
  if (!c) throw new Error(`Unknown verification channel: ${channel}`);
  return c;
};

const hashCode = (channel, target, purpose, code) =>
  hmac(getEnv().OTP_PEPPER, `verification:${channel}:${target}:${purpose}:${code}`);

/** A uniformly random numeric code from the OS CSPRNG (leading zeros kept). */
const newCode = () => String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');

const expired = () =>
  new AppError(400, ERROR_CODES.OTP_EXPIRED, 'This code has expired. Please request a new one.');

/**
 * Creates a code, stores only its hash and delivers it. Enforces a resend cooldown and an hourly cap
 * per channel, address and purpose, and cancels any older unused code (only the newest one works).
 * Throws 429 (OTP_COOLDOWN / RATE_LIMITED) when limited, 503 when the channel is unavailable and
 * 502 when delivery fails (the stored code is removed again).
 */
export async function issueCode({ channel, target, purpose, userId, name }) {
  const via = channelFor(channel);
  if (!via.available()) throw smsUnavailable();

  const now = Date.now();
  const key = { channel, target, purpose };
  const latest = await VerificationCode.findOne(key).sort({ createdAt: -1 }).lean();
  if (latest) {
    const wait = Math.ceil(
      (latest.createdAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000,
    );
    if (wait > 0) {
      throw tooManyRequests(
        `Please wait ${wait} seconds before requesting another code.`,
        ERROR_CODES.OTP_COOLDOWN,
      );
    }
  }
  const sentLastHour = await VerificationCode.countDocuments({
    ...key,
    // trusted(): operator built by the server, exempt from the global sanitizeFilter setting
    createdAt: mongoose.trusted({ $gt: new Date(now - 60 * 60 * 1000) }),
  });
  if (sentLastHour >= MAX_CODES_PER_HOUR) {
    throw tooManyRequests('Too many codes requested. Please try again in an hour.');
  }

  await VerificationCode.updateMany(
    { ...key, consumedAt: null },
    { $set: { consumedAt: new Date(now) } },
  );
  const code = newCode();
  const doc = await VerificationCode.create({
    ...key,
    codeHash: hashCode(channel, target, purpose, code),
    expiresAt: new Date(now + CODE_TTL_MINUTES * 60 * 1000),
    ...(userId ? { user: userId } : {}),
  });

  try {
    await via.deliver({ target, name, code, purpose });
  } catch (err) {
    await VerificationCode.deleteOne({ _id: doc._id }).catch(() => {});
    if (err instanceof AppError) throw err;
    logger.error({ err, channel, purpose }, 'Failed to deliver verification code');
    throw new AppError(
      502,
      ERROR_CODES.INTERNAL_ERROR,
      channel === 'email'
        ? 'We could not send the email. Please check the address and try again.'
        : 'We could not send the code. Please try again.',
    );
  }

  const env = getEnv();
  const devCode =
    env.NODE_ENV === 'development' && channel === 'email' && env.MAIL_PROVIDER === 'console'
      ? { devCode: code }
      : {};
  return { ...SENT_INFO, ...devCode };
}

/**
 * Checks a code and uses it up on success. Every check counts as an attempt, and the attempt is
 * counted atomically before comparing, so parallel guesses cannot go past MAX_ATTEMPTS. The code is
 * cancelled once the limit is reached.
 */
export async function verifyCode({ channel, target, purpose, code }) {
  channelFor(channel);
  const now = new Date();
  const candidate = await VerificationCode.findOneAndUpdate(
    {
      channel,
      target,
      purpose,
      consumedAt: null,
      expiresAt: mongoose.trusted({ $gt: now }),
      attempts: mongoose.trusted({ $lt: MAX_ATTEMPTS }),
    },
    { $inc: { attempts: 1 } },
    { sort: { createdAt: -1 }, returnDocument: 'after' },
  );
  if (!candidate) throw expired();

  if (!timingSafeEqualHex(candidate.codeHash, hashCode(channel, target, purpose, code))) {
    if (candidate.attempts >= MAX_ATTEMPTS) {
      await VerificationCode.updateOne(
        { _id: candidate._id, consumedAt: null },
        { $set: { consumedAt: now } },
      );
      throw new AppError(
        429,
        ERROR_CODES.OTP_TOO_MANY_ATTEMPTS,
        'Too many wrong attempts. Please request a new code.',
      );
    }
    const left = MAX_ATTEMPTS - candidate.attempts;
    throw new AppError(
      400,
      ERROR_CODES.OTP_INVALID,
      `The code is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.`,
    );
  }

  // Atomic use: a parallel request with the same code cannot use it twice.
  const used = await VerificationCode.findOneAndUpdate(
    { _id: candidate._id, consumedAt: null },
    { $set: { consumedAt: now } },
  );
  if (!used) throw expired();
}
