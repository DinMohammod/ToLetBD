import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { authenticator } from 'otplib';
import {
  ERROR_CODES,
  OTP_PURPOSE,
  ROLES,
  USER_STATUS,
  VERIFICATION_PURPOSE,
  parseIdentifier,
} from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { AppError, forbidden, unauthenticated } from '../../lib/errors.js';
import { decryptField, encryptField } from '../../lib/fieldCrypto.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { User } from '../users/user.model.js';
import { logger } from '../../lib/logger.js';
import { smsUnavailable, smsEnabled } from '../../providers/sms/index.js';
import { SENT_INFO, issueCode, verifyCode } from '../verification/verification.service.js';
import { consumeOtp, issueOtp } from './otp.service.js';
import { createSession, revokeAllSessions } from './session.service.js';
import { signChallengeToken, verifyChallengeToken } from './tokens.js';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
const TOTP_STEP_SECONDS = 30;

authenticator.options = { window: 1, step: TOTP_STEP_SECONDS };

// Used so a login for an unknown phone takes as long as one for a known phone (no account enumeration by timing).
let dummyHashPromise;
const dummyHash = () =>
  (dummyHashPromise ??= bcrypt.hash('not-a-real-password-1', getEnv().BCRYPT_ROUNDS));

const invalidCredentials = () =>
  new AppError(401, ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email/mobile number or password.');

const codeExpired = () =>
  new AppError(400, ERROR_CODES.OTP_EXPIRED, 'This code has expired. Please request a new one.');

/** Sends an email code; returns what the client needs for its countdowns. */
const sendEmailCode = (user, purpose) =>
  issueCode({ channel: 'email', target: user.email, purpose, userId: user._id, name: user.name });

/**
 * For endpoints that must answer the same way whether or not an account exists: limits and delivery
 * problems for a real account are logged, not reported, so the reply reveals nothing.
 */
async function sendQuietly(user, purpose) {
  try {
    return await sendEmailCode(user, purpose);
  } catch (err) {
    if (err?.status !== 429) logger.warn({ err, purpose }, 'Email code not sent');
    return SENT_INFO;
  }
}

/**
 * Creates (or refreshes an unconfirmed) account and emails a 6-digit code. Email is required; a
 * mobile number is optional and kept as an unverified contact number (SMS verification is postponed).
 */
export async function register({ name, email, phone, password, accountType }, req) {
  const passwordHash = await bcrypt.hash(password, getEnv().BCRYPT_ROUNDS);
  const roles = accountType === ROLES.OWNER ? [ROLES.USER, ROLES.OWNER] : [ROLES.USER];

  let user = await User.findOne({ email });
  if (user && (user.emailVerified || user.phoneVerified)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'This email address is already registered. Please sign in.',
    );
  }
  // A number already on another account is not saved (the person can add one later), and the reply
  // stays the same, so sign-up cannot be used to check whose number is registered.
  const keepPhone =
    phone &&
    !(await User.exists({ phone, ...(user ? { _id: mongoose.trusted({ $ne: user._id }) } : {}) }));

  const isNewUser = !user;
  if (user) {
    // An unconfirmed account can be replaced: whoever enters the emailed code owns it.
    Object.assign(user, { name, passwordHash, roles });
    if (keepPhone) Object.assign(user, { phone, phoneVerified: false });
    await user.save();
  } else {
    user = await User.create({
      name,
      email,
      ...(keepPhone ? { phone, phoneVerified: false } : {}),
      passwordHash,
      roles,
      emailVerified: false,
    });
  }

  let verification;
  try {
    verification = await sendEmailCode(user, VERIFICATION_PURPOSE.VERIFY_EMAIL);
  } catch (err) {
    if (isNewUser) await User.deleteOne({ _id: user._id }).catch(() => {});
    throw err;
  }
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.REGISTER,
    targetType: 'user',
    targetId: user._id,
    meta: { accountType, via: 'email', withPhone: Boolean(keepPhone) },
  });
  return { user, verification, next: 'verify_email' };
}

/** Confirms the email address with the emailed code, then signs the person in. */
export async function verifyEmail({ email, code }, req) {
  const user = await User.findOne({ email });
  if (!user || user.emailVerified) throw codeExpired();
  await verifyCode({
    channel: 'email',
    target: email,
    purpose: VERIFICATION_PURPOSE.VERIFY_EMAIL,
    code,
  });
  user.emailVerified = true;
  user.emailVerifiedAt = new Date();
  await user.save();
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.EMAIL_VERIFIED,
    targetType: 'user',
    targetId: user._id,
  });
  if (user.status !== USER_STATUS.ACTIVE) {
    throw forbidden(
      'This account is suspended. Please contact support.',
      ERROR_CODES.ACCOUNT_SUSPENDED,
    );
  }
  return completeLogin(user, req);
}

/** Sends a new sign-up code. Same reply whether or not the address is waiting for confirmation. */
export async function resendEmailVerification({ email }) {
  const user = await User.findOne({ email });
  if (!user || user.status !== USER_STATUS.ACTIVE || user.emailVerified) return SENT_INFO;
  return sendQuietly(user, VERIFICATION_PURPOSE.VERIFY_EMAIL);
}

/** Emails a password reset code. Same reply whether or not the account exists. */
export async function forgotPassword({ email }) {
  const user = await User.findOne({ email });
  if (!user || user.status !== USER_STATUS.ACTIVE || !user.emailVerified) return SENT_INFO;
  return sendQuietly(user, VERIFICATION_PURPOSE.RESET_PASSWORD);
}

/**
 * Sends a code. Responds the same way whether or not the account exists, so the endpoint cannot be
 * used to discover registered phone numbers.
 */
export async function requestOtp({ phone, purpose }) {
  if (!smsEnabled()) throw smsUnavailable();
  const user = await User.findOne({ phone });
  const eligible =
    user &&
    user.status === USER_STATUS.ACTIVE &&
    (purpose === OTP_PURPOSE.RESET_PASSWORD ? user.phoneVerified : !user.phoneVerified);
  if (!eligible) return { expiresInSeconds: 300, cooldownSeconds: 60 };
  return issueOtp(phone, purpose);
}

export async function verifyPhone({ phone, code }, req) {
  if (!smsEnabled()) throw smsUnavailable();
  const user = await User.findOne({ phone });
  if (!user || user.phoneVerified) {
    throw new AppError(
      400,
      ERROR_CODES.OTP_EXPIRED,
      'This code has expired. Please request a new one.',
    );
  }
  await consumeOtp(phone, OTP_PURPOSE.VERIFY_PHONE, code);
  user.phoneVerified = true;
  user.phoneVerifiedAt = new Date();
  await user.save();
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PHONE_VERIFIED,
    targetType: 'user',
    targetId: user._id,
  });
  return completeLogin(user, req);
}

async function recordFailedLogin(user, req, reason) {
  const update = { $inc: { failedLoginCount: 1 } };
  const failed = user.failedLoginCount + 1;
  const locked = failed >= MAX_FAILED_LOGINS;
  if (locked) {
    update.$set = {
      lockUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000),
      failedLoginCount: 0,
    };
    delete update.$inc;
  }
  await User.updateOne({ _id: user._id }, update);
  await audit(req, {
    actorId: user._id,
    action: locked ? AUDIT_ACTIONS.ACCOUNT_LOCKED : AUDIT_ACTIONS.LOGIN_FAILED,
    targetType: 'user',
    targetId: user._id,
    meta: { reason },
  });
}

function assertNotLocked(user) {
  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
    throw new AppError(
      423,
      ERROR_CODES.ACCOUNT_LOCKED,
      `Too many failed attempts. Try again in ${minutes} minutes.`,
    );
  }
}

export async function login(
  { identifier, phone, email, password, adminOnly = false, expectedRole },
  req,
) {
  const parsed = parseIdentifier(identifier || phone || email);
  if (!parsed) {
    await bcrypt.compare(password, await dummyHash());
    throw invalidCredentials();
  }
  const query = parsed.type === 'email' ? { email: parsed.value } : { phone: parsed.value };
  const user = await User.findOne(query).select('+passwordHash');
  // A mobile number signs in only once it is verified (numbers are unverified while SMS is off).
  if (!user || (parsed.type === 'phone' && !user.phoneVerified)) {
    await bcrypt.compare(password, await dummyHash());
    throw invalidCredentials();
  }
  assertNotLocked(user);

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    await recordFailedLogin(user, req, 'bad_password');
    throw invalidCredentials();
  }
  if (user.status !== USER_STATUS.ACTIVE) {
    throw forbidden(
      'This account is suspended. Please contact support.',
      ERROR_CODES.ACCOUNT_SUSPENDED,
    );
  }
  // Admin Sign In: checked only after the password is right, so it reveals nothing to a stranger.
  // No session or challenge is issued, and the admin role is still enforced on every admin route.
  if (adminOnly && !user.hasRole(ROLES.ADMIN)) {
    await audit(req, {
      actorId: user._id,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      targetType: 'user',
      targetId: user._id,
      meta: { reason: 'not_admin' },
    });
    throw forbidden(
      'This account does not have admin privileges. Please use the regular Sign In.',
      ERROR_CODES.NOT_ADMIN,
    );
  }
  // User / Owner Sign In tabs: the account must be of the kind chosen. Checked after the password,
  // like the admin check, and no session is created when it fails.
  if (!adminOnly && expectedRole) {
    const mismatch = accountTypeMismatch(user, expectedRole);
    if (mismatch) {
      await audit(req, {
        actorId: user._id,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        targetType: 'user',
        targetId: user._id,
        meta: { reason: mismatch.reason, expectedRole },
      });
      throw forbidden(mismatch.message, mismatch.code);
    }
  }
  // Checked after the password, so only the account holder learns the account is unconfirmed.
  if (!user.emailVerified && !user.phoneVerified) {
    throw forbidden(
      'Please confirm your email address to continue.',
      ERROR_CODES.EMAIL_NOT_VERIFIED,
    );
  }
  if (user.failedLoginCount > 0 || user.lockUntil) {
    await User.updateOne(
      { _id: user._id },
      { $set: { failedLoginCount: 0 }, $unset: { lockUntil: 1 } },
    );
  }
  return completeLogin(user, req);
}

/**
 * Owners and agents sign in on the Owner tab, everyone else on the User tab, admins only through
 * Admin Sign In. Returns why the chosen tab doesn't fit, or null.
 */
function accountTypeMismatch(user, expectedRole) {
  if (user.hasRole(ROLES.ADMIN)) {
    return {
      reason: 'admin_on_user_form',
      code: ERROR_CODES.USE_ADMIN_SIGN_IN,
      message: 'Please use Admin Sign In.',
    };
  }
  const isOwner = user.hasRole(ROLES.OWNER) || user.hasRole(ROLES.AGENT);
  if (expectedRole === 'user' && isOwner) {
    return {
      reason: 'owner_on_user_tab',
      code: ERROR_CODES.WRONG_ACCOUNT_TYPE,
      message: 'This account is registered as a Property Owner. Please switch to Owner Sign In.',
    };
  }
  if (expectedRole === 'owner' && !isOwner) {
    return {
      reason: 'user_on_owner_tab',
      code: ERROR_CODES.WRONG_ACCOUNT_TYPE,
      message: 'This account is registered as a User. Please switch to User Sign In.',
    };
  }
  return null;
}

/** Admins must pass two-factor authentication; everyone else gets a session straight away. */
async function completeLogin(user, req) {
  if (user.hasRole(ROLES.ADMIN)) {
    if (user.twoFactor?.enabled) {
      return { twoFactorRequired: true, challengeToken: signChallengeToken(user, '2fa') };
    }
    return { twoFactorSetupRequired: true, challengeToken: signChallengeToken(user, '2fa_setup') };
  }
  return finishSession(user, req);
}

async function finishSession(user, req) {
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
    targetType: 'user',
    targetId: user._id,
  });
  return createSession(user, req);
}

async function userFromChallenge(challengeToken, typ) {
  let payload;
  try {
    payload = verifyChallengeToken(challengeToken, typ);
  } catch {
    throw unauthenticated(
      'This sign-in step has expired. Please sign in again.',
      ERROR_CODES.TOKEN_INVALID,
    );
  }
  const user = await User.findById(payload.sub).select(
    '+twoFactor.secretEnc +twoFactor.pendingSecretEnc',
  );
  if (!user || user.tokenVersion !== payload.tv || user.status !== USER_STATUS.ACTIVE) {
    throw unauthenticated(
      'This sign-in step has expired. Please sign in again.',
      ERROR_CODES.TOKEN_INVALID,
    );
  }
  assertNotLocked(user);
  return user;
}

/** Returns the time step a valid code belongs to, or null. Rejects codes already used (replay). */
function checkTotp(code, secret, lastUsedStep) {
  const delta = authenticator.checkDelta(code, secret);
  if (delta === null) return null;
  const step = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS) + delta;
  return step > lastUsedStep ? step : null;
}

export async function startTwoFactorSetup({ challengeToken }) {
  const user = await userFromChallenge(challengeToken, '2fa_setup');
  if (user.twoFactor?.enabled) throw forbidden('Two-factor login is already set up');
  // Repeat or simultaneous calls (double clicks, a reloaded page) get the same unconfirmed secret, so the key
  // on screen always matches the stored one. It only becomes active once a valid code confirms it.
  if (!user.twoFactor.pendingSecretEnc) {
    await User.updateOne(
      { _id: user._id, 'twoFactor.pendingSecretEnc': mongoose.trusted({ $exists: false }) },
      { $set: { 'twoFactor.pendingSecretEnc': encryptField(authenticator.generateSecret()) } },
    );
  }
  const stored = await User.findById(user._id).select('+twoFactor.pendingSecretEnc');
  const secret = decryptField(stored.twoFactor.pendingSecretEnc);
  return {
    secret,
    otpauthUrl: authenticator.keyuri(user.phone || user.email, getEnv().TOTP_ISSUER, secret),
  };
}

export async function enableTwoFactor({ challengeToken, code }, req) {
  const user = await userFromChallenge(challengeToken, '2fa_setup');
  if (!user.twoFactor?.pendingSecretEnc) throw forbidden('Start two-factor setup first');
  const secret = decryptField(user.twoFactor.pendingSecretEnc);
  const step = checkTotp(code, secret, user.twoFactor.lastUsedStep || 0);
  if (step === null) {
    await recordFailedLogin(user, req, 'bad_totp_setup');
    throw new AppError(
      400,
      ERROR_CODES.TWO_FACTOR_INVALID,
      'The 6-digit code is incorrect or expired. Please try a fresh code from your authenticator app.',
    );
  }
  user.twoFactor.secretEnc = user.twoFactor.pendingSecretEnc;
  user.twoFactor.pendingSecretEnc = undefined;
  user.twoFactor.enabled = true;
  user.twoFactor.enabledAt = new Date();
  user.twoFactor.lastUsedStep = step;
  await user.save();
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.TWO_FACTOR_ENABLED,
    targetType: 'user',
    targetId: user._id,
  });
  return finishSession(user, req);
}

export async function verifyTwoFactor({ challengeToken, code }, req) {
  const user = await userFromChallenge(challengeToken, '2fa');
  const secret = decryptField(user.twoFactor.secretEnc);
  const step = checkTotp(code, secret, user.twoFactor.lastUsedStep || 0);
  if (step === null) {
    await recordFailedLogin(user, req, 'bad_totp');
    await audit(req, {
      actorId: user._id,
      action: AUDIT_ACTIONS.TWO_FACTOR_FAILED,
      targetType: 'user',
      targetId: user._id,
    });
    throw new AppError(
      400,
      ERROR_CODES.TWO_FACTOR_INVALID,
      'The 6-digit code is incorrect or expired. Please try a fresh code from your authenticator app.',
    );
  }
  await User.updateOne(
    { _id: user._id },
    { $set: { 'twoFactor.lastUsedStep': step, failedLoginCount: 0 }, $unset: { lockUntil: 1 } },
  );
  return finishSession(user, req);
}

export async function resetPassword({ email, code, newPassword }, req) {
  const user = await User.findOne({ email });
  if (!user || !user.emailVerified || user.status !== USER_STATUS.ACTIVE) throw codeExpired();
  await verifyCode({
    channel: 'email',
    target: email,
    purpose: VERIFICATION_PURPOSE.RESET_PASSWORD,
    code,
  });
  const passwordHash = await bcrypt.hash(newPassword, getEnv().BCRYPT_ROUNDS);
  await User.updateOne(
    { _id: user._id },
    {
      $set: { passwordHash, failedLoginCount: 0 },
      $inc: { tokenVersion: 1 },
      $unset: { lockUntil: 1 },
    },
  );
  await revokeAllSessions(user._id, 'password_reset');
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PASSWORD_RESET,
    targetType: 'user',
    targetId: user._id,
  });
}

export async function changePassword(userId, { currentPassword, newPassword }, req) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError(400, ERROR_CODES.INVALID_CREDENTIALS, 'Current password is incorrect', [
      { path: 'currentPassword', message: 'Current password is incorrect' },
    ]);
  }
  user.passwordHash = await bcrypt.hash(newPassword, getEnv().BCRYPT_ROUNDS);
  user.tokenVersion += 1;
  await user.save();
  await revokeAllSessions(user._id, 'password_changed');
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    targetType: 'user',
    targetId: user._id,
  });
  // Keep the current device signed in with a fresh session; every other device is signed out.
  return createSession(user, req);
}
