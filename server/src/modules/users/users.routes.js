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
import { Otp } from '../auth/otp.model.js';
import {
  phoneCodeAccountLimiter,
  phoneCodeIpLimiter,
  phoneConfirmLimiter,
} from '../../middleware/rateLimit.js';
import { consumeOtp, issueOtp } from '../auth/otp.service.js';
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

/** Per-account caps on number-change codes, counted in the database (24 hours, every server). */
export const PHONE_CHANGE_CODES_PER_DAY = 5;
export const PHONE_CHANGE_NUMBERS_PER_DAY = 3;

async function assertPhoneChangeAllowance(userId, phone) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await Otp.find({
    user: userId,
    purpose: OTP_PURPOSE.CHANGE_PHONE,
    createdAt: mongoose.trusted({ $gte: since }),
  })
    .select('phone')
    .lean();
  if (recent.length >= PHONE_CHANGE_CODES_PER_DAY) {
    throw tooManyRequests(
      'You have asked for too many codes today. Please try again tomorrow.',
      ERROR_CODES.OTP_DAILY_LIMIT,
    );
  }
  const numbers = new Set(recent.map((o) => o.phone));
  if (!numbers.has(phone) && numbers.size >= PHONE_CHANGE_NUMBERS_PER_DAY) {
    throw tooManyRequests(
      'You have tried too many different numbers today. Please try again tomorrow.',
      ERROR_CODES.OTP_DAILY_LIMIT,
    );
  }
}

usersRouter.post(
  '/me/phone',
  phoneCodeIpLimiter(),
  phoneCodeAccountLimiter(),
  validate({ body: changePhoneSchema }),
  async (req, res) => {
    const { phone } = req.body;
    if (phone === req.user.phone) throw badRequest('This is already your mobile number');
    await assertPhoneFree(phone, req.user._id);
    // Checked before any SMS is sent: a refused request never reaches the SMS provider.
    await assertPhoneChangeAllowance(req.user._id, phone);
    const sent = await issueOtp(phone, OTP_PURPOSE.CHANGE_PHONE, { userId: req.user._id });
    res.json({ sent: true, phone, ...sent });
  },
);

usersRouter.post(
  '/me/phone/verify',
  phoneConfirmLimiter(),
  validate({ body: confirmPhoneSchema }),
  async (req, res) => {
    const { phone, code } = req.body;
    await consumeOtp(phone, OTP_PURPOSE.CHANGE_PHONE, code);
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
