import mongoose from 'mongoose';
import { ERROR_CODES, OTP_LENGTH } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { hmac, randomNumericCode, timingSafeEqualHex } from '../../lib/crypto.js';
import { AppError, tooManyRequests } from '../../lib/errors.js';
import { getSmsProvider } from '../../providers/sms/index.js';
import { Otp } from './otp.model.js';

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;

const hashCode = (phone, purpose, code) => hmac(getEnv().OTP_PEPPER, `${phone}:${purpose}:${code}`);

const MESSAGES = {
  verify_phone: (code) =>
    `Your verification code is ${code}. It expires in 5 minutes. Do not share it.`,
  reset_password: (code) =>
    `Your password reset code is ${code}. It expires in 5 minutes. Do not share it.`,
  change_phone: (code) =>
    `Your ToLetBD code to confirm this as your new mobile number is ${code}. It expires in 5 minutes.`,
};

/**
 * Creates and sends a code, enforcing a resend cooldown and an hourly cap per phone and purpose.
 * userId (optional): the signed-in account that asked (changing the mobile number). The code is
 * then tied to that account: only its own older codes are cancelled, and only it can use the code.
 * Without userId (sign-up, password reset) nothing changes.
 */
export async function issueOtp(phone, purpose, { userId } = {}) {
  const now = Date.now();
  const latest = await Otp.findOne({ phone, purpose }).sort({ createdAt: -1 });
  if (latest && now - latest.createdAt.getTime() < OTP_RESEND_COOLDOWN_SECONDS * 1000) {
    const wait = Math.ceil(
      (OTP_RESEND_COOLDOWN_SECONDS * 1000 - (now - latest.createdAt.getTime())) / 1000,
    );
    throw tooManyRequests(
      `Please wait ${wait} seconds before requesting another code`,
      ERROR_CODES.OTP_COOLDOWN,
    );
  }
  const sentLastHour = await Otp.countDocuments({
    phone,
    purpose,
    // trusted(): operator built by the server, exempt from the global sanitizeFilter setting
    createdAt: mongoose.trusted({ $gte: new Date(now - 60 * 60 * 1000) }),
  });
  if (sentLastHour >= OTP_MAX_PER_HOUR) {
    throw tooManyRequests('Too many codes requested. Please try again later.');
  }

  // Only the newest code is valid (per account when userId is given, so one account can't cancel
  // another account's code for the same number).
  await Otp.updateMany(
    { phone, purpose, consumedAt: null, ...(userId ? { user: userId } : {}) },
    { $set: { consumedAt: new Date(now) } },
  );

  const code = randomNumericCode(OTP_LENGTH);
  await Otp.create({
    phone,
    purpose,
    codeHash: hashCode(phone, purpose, code),
    expiresAt: new Date(now + OTP_TTL_SECONDS * 1000),
    ...(userId ? { user: userId } : {}),
  });
  await getSmsProvider().send(phone, MESSAGES[purpose](code));
  return { expiresInSeconds: OTP_TTL_SECONDS, cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS };
}

/**
 * Checks a code and consumes it on success. Wrong codes count attempts; the code dies after the limit.
 * userId (optional): only a code sent at that account's request is accepted.
 */
export async function consumeOtp(phone, purpose, code, { userId } = {}) {
  const otp = await Otp.findOne({
    phone,
    purpose,
    consumedAt: null,
    ...(userId ? { user: userId } : {}),
  }).sort({ createdAt: -1 });
  if (!otp || otp.expiresAt.getTime() < Date.now()) {
    throw new AppError(
      400,
      ERROR_CODES.OTP_EXPIRED,
      'This code has expired. Please request a new one.',
    );
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw new AppError(
      429,
      ERROR_CODES.OTP_TOO_MANY_ATTEMPTS,
      'Too many wrong attempts. Please request a new code.',
    );
  }
  if (!timingSafeEqualHex(otp.codeHash, hashCode(phone, purpose, code))) {
    await Otp.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
    throw new AppError(400, ERROR_CODES.OTP_INVALID, 'The code is not correct');
  }
  // Atomic consume: a parallel request with the same code cannot use it twice.
  const consumed = await Otp.findOneAndUpdate(
    { _id: otp._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  );
  if (!consumed) {
    throw new AppError(400, ERROR_CODES.OTP_EXPIRED, 'This code has already been used');
  }
}
