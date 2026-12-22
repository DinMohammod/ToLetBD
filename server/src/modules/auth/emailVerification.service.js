import mongoose from 'mongoose';
import { ERROR_CODES } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { hmac, randomToken } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { sendVerificationEmail } from '../../providers/mail/index.js';
import { EmailToken } from './emailToken.model.js';

export const TOKEN_TTL_MINUTES = 30;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_PER_HOUR = 5;

const invalidToken = () =>
  new AppError(
    400,
    ERROR_CODES.EMAIL_TOKEN_INVALID,
    'This verification link is invalid or has expired. Please request a new confirmation email.',
  );

/** Issues a hashed, expiring one-time email verification token and sends the confirmation link. */
export async function issueEmailVerification(user) {
  const now = Date.now();
  const latest = await EmailToken.findOne({ email: user.email }).sort({ createdAt: -1 }).lean();
  if (latest) {
    const waitSeconds = Math.ceil(
      (latest.createdAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000,
    );
    if (waitSeconds > 0) {
      throw new AppError(
        429,
        ERROR_CODES.RATE_LIMITED,
        `Please wait ${waitSeconds} seconds before requesting another confirmation email.`,
      );
    }
  }

  const recentCount = await EmailToken.countDocuments({
    email: user.email,
    createdAt: mongoose.trusted({ $gt: new Date(now - 60 * 60 * 1000) }),
  });
  if (recentCount >= MAX_PER_HOUR) {
    throw new AppError(
      429,
      ERROR_CODES.RATE_LIMITED,
      'Too many confirmation emails requested. Please try again in an hour.',
    );
  }

  const env = getEnv();
  const rawToken = randomToken(32);
  const tokenHash = hmac(env.OTP_PEPPER, rawToken);
  const expiresAt = new Date(now + TOKEN_TTL_MINUTES * 60 * 1000);

  const tokenDoc = await EmailToken.create({
    userId: user._id,
    email: user.email,
    tokenHash,
    expiresAt,
  });

  const baseUrl = env.APP_URL.replace(/\/$/, '');
  const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendVerificationEmail({ to: user.email, name: user.name, verifyUrl });
  } catch (err) {
    await EmailToken.deleteOne({ _id: tokenDoc._id }).catch(() => {});
    logger.error({ err }, 'Failed to send verification email');
    throw new AppError(
      502,
      ERROR_CODES.INTERNAL_ERROR,
      'Could not send the confirmation email. Please check your email address and try again.',
    );
  }

  return {
    expiresInMinutes: TOKEN_TTL_MINUTES,
    cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    ...(env.NODE_ENV === 'development' && env.MAIL_PROVIDER === 'console'
      ? { devVerifyUrl: verifyUrl }
      : {}),
  };
}

/** Atomically consumes a valid verification token and invalidates any other unused tokens for that user. */
export async function consumeEmailVerification(rawToken) {
  const tokenHash = hmac(getEnv().OTP_PEPPER, rawToken);
  const now = new Date();
  const record = await EmailToken.findOneAndUpdate(
    {
      tokenHash,
      consumedAt: mongoose.trusted({ $exists: false }),
      expiresAt: mongoose.trusted({ $gt: now }),
    },
    { $set: { consumedAt: now } },
    { returnDocument: 'after' },
  );
  if (!record) throw invalidToken();

  await EmailToken.updateMany(
    {
      userId: record.userId,
      consumedAt: mongoose.trusted({ $exists: false }),
    },
    { $set: { consumedAt: now } },
  );

  return { userId: record.userId, email: record.email };
}
