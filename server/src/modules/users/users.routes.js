import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import {
  ERROR_CODES,
  OTP_PURPOSE,
  ROLES,
  changePhoneSchema,
  confirmPhoneSchema,
  ownerContactSchema,
  updateProfileSchema,
} from '@pp/shared';
import { AppError, badRequest, forbidden, tooManyRequests } from '../../lib/errors.js';
import crypto from 'node:crypto';
import { getEnv } from '../../config/env.js';
import { hmac } from '../../lib/crypto.js';
import { PhoneChangeQuota } from './phoneChangeQuota.model.js';
import {
  phoneCodeAccountLimiter,
  phoneCodeIpLimiter,
  phoneConfirmLimiter,
} from '../../middleware/rateLimit.js';
import { consumeOtp, issueOtp } from '../auth/otp.service.js';
import { smsEnabled } from '../../providers/sms/index.js';
import { removeUserAvatar, saveUserAvatar } from '../../lib/storage/index.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { User } from './user.model.js';

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});

function singleAvatar(req, res, next) {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE')
      return next(badRequest('Profile photo must be under 5 MB'));
    if (err) return next(badRequest('Upload one photo at a time'));
    if (!req.file) return next(badRequest('Choose a JPG, PNG or WebP photo'));
    next();
  });
}

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.get('/me', (req, res) => res.json({ user: req.user }));

usersRouter.patch('/me', validate({ body: updateProfileSchema }), async (req, res) => {
  req.user.name = req.body.name;
  await req.user.save();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    targetType: 'user',
    targetId: req.user._id,
  });
  res.json({ user: req.user });
});

/**
 * Changing the sign-in mobile number takes two steps, so nobody can move an account to a number
 * they don't own: a code is sent to the new number, then the code confirms it.
 */
async function assertPhoneFree(phone, userId) {
  if (await User.exists({ phone, _id: mongoose.trusted({ $ne: userId }) })) {
    throw new AppError(
      409,
      ERROR_CODES.PHONE_IN_USE,
      'This number belongs to another ToLetBD account',
    );
  }
}

/** Per-account caps on number-change codes, kept in the database (rolling 24 hours, every server). */
/**
 * In-memory request limiters, one set per app instance: a new instance (e.g. after a restart)
 * starts with empty counters. Only the database quota below survives a restart.
 */
function perApp(makeLimiter) {
  const byApp = new WeakMap();
  return (req, res, next) => {
    let limiter = byApp.get(req.app);
    if (!limiter) {
      limiter = makeLimiter();
      byApp.set(req.app, limiter);
    }
    return limiter(req, res, next);
  };
}
const phoneCodeIp = perApp(phoneCodeIpLimiter);
const phoneCodeAccount = perApp(phoneCodeAccountLimiter);
const phoneConfirm = perApp(phoneConfirmLimiter);

export const PHONE_CHANGE_CODES_PER_DAY = 5;
export const PHONE_CHANGE_NUMBERS_PER_DAY = 3;
const QUOTA_KEY_VERSION = 1;

/** Keyed hash of a normalised number: the quota never stores the number itself. */
const quotaPhoneHash = (phone) => hmac(getEnv().OTP_PEPPER, `phone_change_quota:${phone}`);

/**
 * Reserves one number-change send for this account, atomically: in a single update on the
 * account's quota record it drops sends older than 24 h, checks both caps against what is left and,
 * only if allowed, adds this send. Updates to one record are applied one after another, so
 * simultaneous requests always see each other's reservations. Returns the reservation id.
 */
async function reservePhoneChange(userId, phone) {
  const rid = crypto.randomUUID();
  const now = new Date();
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const phoneHash = quotaPhoneHash(phone);
  const entry = { rid, phoneHash, kv: QUOTA_KEY_VERSION, at: now };
  const pipeline = [
    {
      $set: {
        sends: {
          $filter: {
            input: { $ifNull: ['$sends', []] },
            as: 's',
            cond: { $gte: ['$$s.at', since] },
          },
        },
      },
    },
    {
      $set: {
        lastOk: {
          $and: [
            { $lt: [{ $size: '$sends' }, PHONE_CHANGE_CODES_PER_DAY] },
            {
              $or: [
                { $in: [phoneHash, '$sends.phoneHash'] },
                {
                  $lt: [
                    { $size: { $setUnion: ['$sends.phoneHash', []] } },
                    PHONE_CHANGE_NUMBERS_PER_DAY,
                  ],
                },
              ],
            },
          ],
        },
      },
    },
    {
      $set: {
        sends: {
          $cond: ['$lastOk', { $concatArrays: ['$sends', [{ $literal: entry }]] }, '$sends'],
        },
      },
    },
  ];
  const run = () =>
    PhoneChangeQuota.findOneAndUpdate({ user: userId }, pipeline, {
      upsert: true,
      returnDocument: 'after',
      updatePipeline: true,
      setDefaultsOnInsert: false,
    }).lean();

  let quota;
  try {
    quota = await run();
  } catch (err) {
    // Two first requests for a new account can both try to create the record: the unique index
    // refuses the second, which retries once and then sees the first one's record.
    if (err?.code !== 11000 || !err?.keyPattern?.user) throw err;
    quota = await run();
  }
  if (!quota?.lastOk) {
    const codesFull = (quota?.sends?.length ?? 0) >= PHONE_CHANGE_CODES_PER_DAY;
    throw tooManyRequests(
      codesFull
        ? 'You have asked for too many codes today. Please try again tomorrow.'
        : 'You have tried too many different numbers today. Please try again tomorrow.',
      ERROR_CODES.OTP_DAILY_LIMIT,
    );
  }
  return rid;
}

/** Stores a mobile number without verifying it (used while SMS is unavailable). */
async function saveUnverifiedPhone(req, phone) {
  const before = req.user.phone ?? null;
  req.user.phone = phone;
  req.user.phoneVerified = false;
  req.user.phoneVerifiedAt = undefined;
  try {
    await req.user.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(
        409,
        ERROR_CODES.PHONE_IN_USE,
        'This number belongs to another ToLetBD account',
      );
    }
    throw err;
  }
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    targetType: 'user',
    targetId: req.user._id,
    meta: { updated: ['phone'], hadPhone: Boolean(before), phoneVerified: false },
  });
}

/** Gives back one reservation: removes only the entry with this request's own id. */
const releasePhoneChange = (userId, rid) =>
  PhoneChangeQuota.updateOne({ user: userId }, { $pull: { sends: { rid } } });

usersRouter.post(
  '/me/phone',
  phoneCodeIp,
  phoneCodeAccount,
  validate({ body: changePhoneSchema }),
  async (req, res) => {
    const { phone } = req.body;
    if (phone === req.user.phone) throw badRequest('This is already your mobile number');
    await assertPhoneFree(phone, req.user._id);
    if (!smsEnabled()) {
      // SMS verification is postponed: keep the number as an unverified contact number. It cannot
      // be used to sign in until it is verified, and no SMS is sent, so no code quota applies.
      await saveUnverifiedPhone(req, phone);
      return res.json({ sent: false, saved: true, user: req.user });
    }
    // Reserved before any SMS is sent: a refused request never reaches the SMS provider.
    const rid = await reservePhoneChange(req.user._id, phone);
    let sent;
    try {
      sent = await issueOtp(phone, OTP_PURPOSE.CHANGE_PHONE, { userId: req.user._id });
    } catch (err) {
      // Refused before sending (per-number cooldown or hourly cap): give back this reservation.
      // Any other failure keeps it, since a send may have been attempted.
      if (err?.status === 429) await releasePhoneChange(req.user._id, rid);
      throw err;
    }
    res.json({ sent: true, phone, ...sent });
  },
);

usersRouter.post(
  '/me/phone/verify',
  phoneConfirm,
  validate({ body: confirmPhoneSchema }),
  async (req, res) => {
    const { phone, code } = req.body;
    // Only a code sent at this account's request is accepted.
    await consumeOtp(phone, OTP_PURPOSE.CHANGE_PHONE, code, { userId: req.user._id });
    await assertPhoneFree(phone, req.user._id);
    const before = req.user.phone ?? null;
    req.user.phone = phone;
    req.user.phoneVerified = true;
    req.user.phoneVerifiedAt = new Date();
    try {
      await req.user.save();
    } catch (err) {
      if (err?.code === 11000) {
        throw new AppError(
          409,
          ERROR_CODES.PHONE_IN_USE,
          'This number belongs to another ToLetBD account',
        );
      }
      throw err;
    }
    await audit(req, {
      actorId: req.user._id,
      action: AUDIT_ACTIONS.PROFILE_UPDATED,
      targetType: 'user',
      targetId: req.user._id,
      meta: { updated: ['phone'], hadPhone: Boolean(before) },
    });
    res.json({ user: req.user });
  },
);

usersRouter.patch(
  '/me/contact',
  requireRole(ROLES.OWNER, ROLES.AGENT),
  validate({ body: ownerContactSchema }),
  async (req, res) => {
    req.user.contactPhone = req.body.contactPhone;
    req.user.whatsappPhone = req.body.whatsappPhone;
    await req.user.save();
    await audit(req, {
      actorId: req.user._id,
      action: AUDIT_ACTIONS.PROFILE_UPDATED,
      targetType: 'user',
      targetId: req.user._id,
      meta: { updated: ['contactPhone', 'whatsappPhone'] },
    });
    res.json({ user: req.user });
  },
);

usersRouter.post('/me/avatar', singleAvatar, async (req, res) => {
  const { storageKey, url } = await saveUserAvatar(req.file.buffer);
  const user = await User.findById(req.user._id).select('+avatarStorageKey');
  const previousKey = user.avatarStorageKey;
  user.avatarUrl = url;
  user.avatarStorageKey = storageKey;
  await user.save();
  if (previousKey) await removeUserAvatar(previousKey);
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    targetType: 'user',
    targetId: req.user._id,
  });
  res.json({ user });
});

usersRouter.delete('/me/avatar', async (req, res) => {
  const user = await User.findById(req.user._id).select('+avatarStorageKey');
  const previousKey = user.avatarStorageKey;
  user.avatarUrl = null;
  user.avatarStorageKey = null;
  await user.save();
  if (previousKey) await removeUserAvatar(previousKey);
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    targetType: 'user',
    targetId: req.user._id,
  });
  res.json({ user });
});

/**
 * The account type (User or Property Owner) is chosen at sign-up and never changes (decision 46).
 * This old self-service upgrade now always refuses. Admin-only role management is separate.
 */
usersRouter.post('/me/become-owner', () => {
  throw forbidden(
    'Account role cannot be changed after registration. Please create a new account for a different role.',
    ERROR_CODES.ROLE_LOCKED,
  );
});
