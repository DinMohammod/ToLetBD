import bcrypt from 'bcrypt';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { testOutbox } from '../src/providers/sms/index.js';
import { testMailOutbox } from '../src/providers/mail/index.js';
import { User } from '../src/modules/users/user.model.js';
import {
  OwnerSubscription,
  OwnerSubscriptionPlan,
} from '../src/modules/ownerPlans/ownerPlan.model.js';
import { ensureOwnerPlansSeeded } from '../src/modules/ownerPlans/ownerPlan.service.js';

export const makeApp = (opts = { rateLimits: false }) => createApp(opts);

export const PASSWORD = 'secret123';

/** The newest code sent to a phone, read from the test SMS outbox. */
export function lastCode(phone) {
  const msg = [...testOutbox].reverse().find((m) => m.phone === phone);
  return msg?.message.match(/\b(\d{6})\b/)?.[1];
}

/** The email address signUp() uses for a test account with this phone number. */
export const emailFor = (phone) => `u${phone}@example.com`;

/** The newest 6-digit code emailed to an address, read from the test mail outbox. */
export function lastEmailCode(email) {
  const msg = [...testMailOutbox].reverse().find((m) => m.to === email);
  return msg?.text.match(/\b(\d{6})\b/)?.[1];
}

export function refreshCookie(res) {
  const raw = [].concat(res.headers['set-cookie'] || []).find((c) => c.startsWith('pp_rt='));
  return raw?.split(';')[0];
}

/**
 * Registers a user through the API and confirms the email with the emailed code; returns the access
 * token, cookie and user. The phone number is saved as an unverified contact number (and used to
 * derive a unique test email address unless one is given).
 */
export async function signUp(
  app,
  {
    phone = '01712345678',
    name = 'Rahim Uddin',
    accountType = 'user',
    email = emailFor(phone),
  } = {},
) {
  await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, ...(phone ? { phone } : {}), password: PASSWORD, accountType })
    .expect(201);
  const res = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({ email, code: lastEmailCode(email) })
    .expect(200);
  return { token: res.body.accessToken, cookie: refreshCookie(res), user: res.body.user };
}

/** Creates an admin directly in the database (admins are never created through the API). */
export async function createAdmin({ phone = '01811111111' } = {}) {
  return User.create({
    name: 'Admin',
    phone,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    roles: ['user', 'admin'],
    phoneVerified: true,
  });
}

/**
 * Marks an owner eligible to create/submit listings in test fixtures. By default it also puts them
 * on the Professional plan (50 live listings), so tests about other things aren't stopped by the
 * Free plan's one-listing limit. Pass plan: null to keep them on Free.
 */
export async function makeOwnerEligible(
  userId,
  {
    contactPhone = '01711112222',
    whatsappPhone = '01811112222',
    verificationLevel = 'identity',
    plan = 'professional',
  } = {},
) {
  if (plan) await giveOwnerPlan(userId, plan);
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        contactPhone,
        whatsappPhone,
        verificationLevel,
        verifiedAt: new Date(),
      },
    },
  );
}

/**
 * An admin access token without going through the sign-in screens (the 2FA flow has its own tests).
 * The token is real: the API checks it exactly like one from a sign-in.
 */
export async function adminToken(opts) {
  const { signAccessToken } = await import('../src/modules/auth/tokens.js');
  const admin = await createAdmin(opts);
  return { token: signAccessToken(admin), admin };
}

/** Puts an owner on a paid plan for 30 days, as if they had paid. */
export async function giveOwnerPlan(userId, slug, { days = 30 } = {}) {
  await ensureOwnerPlansSeeded();
  const plan = await OwnerSubscriptionPlan.findOne({ slug }).lean();
  const now = new Date();
  return OwnerSubscription.create({
    owner: userId,
    plan: plan._id,
    planSlug: slug,
    startedAt: now,
    expiresAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
  });
}
