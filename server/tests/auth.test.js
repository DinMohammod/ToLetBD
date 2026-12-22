import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { getEnv, resetEnvCache } from '../src/config/env.js';
import { testOutbox } from '../src/providers/sms/index.js';
import { setTestMailFailure, testMailOutbox } from '../src/providers/mail/index.js';
import { User } from '../src/modules/users/user.model.js';
import { RefreshToken } from '../src/modules/auth/refreshToken.model.js';
import { VerificationCode } from '../src/modules/verification/verificationCode.model.js';
import {
  PASSWORD,
  createAdmin,
  emailFor,
  lastEmailCode,
  makeApp,
  refreshCookie,
  signUp,
} from './helpers.js';

const api = '/api/v1/auth';
const phone = '01712345678';
const email = emailFor(phone);

const register = (app, body = {}) =>
  request(app)
    .post(`${api}/register`)
    .send({ name: 'Rahim', email, password: PASSWORD, ...body });

/** Moves every stored code back in time, so the resend cooldown (or the code itself) has passed. */
// Raw driver: Mongoose treats createdAt as immutable and would silently drop the change.
const ageCodes = (ms) =>
  VerificationCode.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - ms) } });

const mailsTo = (to) => testMailOutbox.filter((m) => m.to === to);

describe('registration with an emailed code', () => {
  it('registers without a session, emails a 6-digit code stored only as a hash, and sends no SMS', async () => {
    const app = makeApp();
    const res = await register(app, {
      email: 'Rahim@Example.com',
      phone: '+880 1712-345678',
    }).expect(201);
    expect(res.body.next).toBe('verify_email');
    expect(res.body.accessToken).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body.user).toMatchObject({
      email: 'rahim@example.com',
      emailVerified: false,
      phone, // normalised, kept as an unverified contact number
      phoneVerified: false,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.verification).toEqual({ expiresInSeconds: 600, cooldownSeconds: 60 });
    expect(testOutbox).toHaveLength(0);

    const code = lastEmailCode('rahim@example.com');
    expect(code).toMatch(/^\d{6}$/);
    const [mail] = mailsTo('rahim@example.com');
    expect(mail.subject).toMatch(/verification code/i);
    expect(mail.html).toContain(code);
    const stored = await VerificationCode.findOne({ target: 'rahim@example.com' }).lean();
    expect(stored).toMatchObject({ channel: 'email', purpose: 'verify_email', attempts: 0 });
    expect(JSON.stringify(stored)).not.toContain(code); // only the keyed hash is stored
    const lifetime = stored.expiresAt.getTime() - stored.createdAt.getTime();
    expect(lifetime).toBeGreaterThan(10 * 60 * 1000 - 5000); // 10 minutes
    expect(lifetime).toBeLessThanOrEqual(10 * 60 * 1000);
  });

  it('requires an email address; a mobile number alone is not enough', async () => {
    const app = makeApp();
    const res = await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone, password: PASSWORD })
      .expect(400);
    expect(res.body.error.details.some((d) => d.path === 'email')).toBe(true);
    expect(await User.countDocuments()).toBe(0);
  });

  it('does not allow choosing roles or admin at registration', async () => {
    const app = makeApp();
    await register(app, { roles: ['admin'] }).expect(400);
    await register(app, { accountType: 'admin' }).expect(400);
  });

  it('registers an owner with the owner role', async () => {
    const { user } = await signUp(makeApp(), { accountType: 'owner' });
    expect(user.roles).toEqual(['user', 'owner']);
    expect(user.emailVerified).toBe(true);
  });

  it('blocks sign-in until the email is confirmed, telling only the password holder', async () => {
    const app = makeApp();
    await register(app, { phone }).expect(201);
    const blocked = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    const wrong = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: 'wrong1234' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    // The unverified mobile number cannot be used to sign in at all.
    const byPhone = await request(app)
      .post(`${api}/login`)
      .send({ identifier: phone, password: PASSWORD })
      .expect(401);
    expect(byPhone.body.error).toEqual(wrong.body.error);
  });

  it('confirms the email, signs in with an httpOnly cookie, and the code cannot be reused', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const code = lastEmailCode(email);
    const res = await request(app).post(`${api}/verify-email`).send({ email, code }).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.user.emailVerified).toBe(true);
    const cookie = [].concat(res.headers['set-cookie']).find((c) => c.startsWith('pp_rt='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const again = await request(app).post(`${api}/verify-email`).send({ email, code }).expect(400);
    expect(again.body.error.code).toBe('OTP_EXPIRED');
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
  });

  it('cancels a code after 5 wrong attempts', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const code = lastEmailCode(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 1; i <= 4; i += 1) {
      const r = await request(app)
        .post(`${api}/verify-email`)
        .send({ email, code: wrong })
        .expect(400);
      expect(r.body.error.code).toBe('OTP_INVALID');
      expect(r.body.error.message).toMatch(new RegExp(`${5 - i} tr`));
    }
    const fifth = await request(app)
      .post(`${api}/verify-email`)
      .send({ email, code: wrong })
      .expect(429);
    expect(fifth.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
    // Even the right code is refused now.
    const right = await request(app).post(`${api}/verify-email`).send({ email, code }).expect(400);
    expect(right.body.error.code).toBe('OTP_EXPIRED');
  });

  it('never lets parallel guesses go past the attempt limit', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const code = lastEmailCode(email);
    const wrong = code === '000000' ? '111111' : '000000';
    await Promise.all(
      Array.from({ length: 12 }, () =>
        request(app).post(`${api}/verify-email`).send({ email, code: wrong }),
      ),
    );
    const stored = await VerificationCode.findOne({ target: email }).lean();
    expect(stored.attempts).toBe(5);
    expect(stored.consumedAt).toBeTruthy();
  });

  it('accepts a code only once when it is submitted twice at the same time', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const code = lastEmailCode(email);
    const results = await Promise.all([
      request(app).post(`${api}/verify-email`).send({ email, code }),
      request(app).post(`${api}/verify-email`).send({ email, code }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('rejects an expired code', async () => {
    const app = makeApp();
    await register(app).expect(201);
    await VerificationCode.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(app)
      .post(`${api}/verify-email`)
      .send({ email, code: lastEmailCode(email) })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_EXPIRED');
  });

  it('resends after the cooldown, and only the newest code works', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const first = lastEmailCode(email);

    // Within the 60-second cooldown nothing is sent, and the reply is the usual one.
    const early = await request(app).post(`${api}/email/resend`).send({ email }).expect(200);
    expect(early.body.verification).toEqual({ expiresInSeconds: 600, cooldownSeconds: 60 });
    expect(mailsTo(email)).toHaveLength(1);

    await ageCodes(61_000);
    await request(app).post(`${api}/email/resend`).send({ email }).expect(200);
    expect(mailsTo(email)).toHaveLength(2);
    const second = lastEmailCode(email);
    if (first !== second) {
      await request(app).post(`${api}/verify-email`).send({ email, code: first }).expect(400);
    }
    await request(app).post(`${api}/verify-email`).send({ email, code: second }).expect(200);
  });

  it('sends at most 5 codes an hour to one address', async () => {
    const app = makeApp();
    await register(app).expect(201);
    for (let i = 0; i < 6; i += 1) {
      await ageCodes(61_000 + i); // past the cooldown, still inside the hour
      await request(app).post(`${api}/email/resend`).send({ email }).expect(200);
    }
    expect(mailsTo(email)).toHaveLength(5);
  });

  it('answers resend the same way for unknown and confirmed addresses, sending nothing', async () => {
    const app = makeApp();
    await signUp(app);
    const before = testMailOutbox.length;
    const unknown = await request(app)
      .post(`${api}/email/resend`)
      .send({ email: 'nobody@example.com' })
      .expect(200);
    const confirmed = await request(app).post(`${api}/email/resend`).send({ email }).expect(200);
    expect(unknown.body).toEqual(confirmed.body);
    expect(testMailOutbox).toHaveLength(before);
  });

  it('refuses a second sign-up for a confirmed email, but lets an unconfirmed one be replaced', async () => {
    const app = makeApp();
    await register(app, { email: 'a@example.com' }).expect(201);
    await ageCodes(61_000);
    // Unconfirmed: the new sign-up replaces it, and the code goes to the same inbox.
    await register(app, { email: 'a@example.com', name: 'Second try' }).expect(201);
    expect(await User.countDocuments({ email: 'a@example.com' })).toBe(1);
    await request(app)
      .post(`${api}/verify-email`)
      .send({ email: 'a@example.com', code: lastEmailCode('a@example.com') })
      .expect(200);
    const dup = await register(app, { email: 'a@example.com' }).expect(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it("does not save a mobile number that belongs to another account, and doesn't say so", async () => {
    const app = makeApp();
    await signUp(app, { phone });
    const res = await register(app, { email: 'other@example.com', phone }).expect(201);
    expect(res.body.next).toBe('verify_email');
    expect(res.body.user.phone).toBeUndefined();
    expect(await User.countDocuments({ phone })).toBe(1);
  });

  it('rejects invalid emails without creating records and rolls back when the email cannot be sent', async () => {
    const app = makeApp();
    for (const badEmail of ['not-an-email', 'user@localhost', 'bad..dot@gmail.com']) {
      await register(app, { email: badEmail }).expect(400);
    }
    expect(await User.countDocuments()).toBe(0);
    expect(await VerificationCode.countDocuments()).toBe(0);

    setTestMailFailure(new Error('Resend rejected'));
    const failed = await register(app, { email: 'fail@example.com' }).expect(502);
    expect(failed.body.error.message).toMatch(/could not send/i);
    expect(await User.countDocuments({ email: 'fail@example.com' })).toBe(0);
    expect(await VerificationCode.countDocuments({ target: 'fail@example.com' })).toBe(0);
  });
});

describe('SMS is postponed', () => {
  afterEach(() => {
    process.env.SMS_PROVIDER = 'console';
    resetEnvCache();
  });

  it('refuses phone-code routes with SMS_UNAVAILABLE when no SMS provider is configured', async () => {
    process.env.SMS_PROVIDER = 'disabled';
    resetEnvCache();
    const app = makeApp();
    const sent = await request(app)
      .post(`${api}/otp/request`)
      .send({ phone, purpose: 'verify_phone' })
      .expect(503);
    expect(sent.body.error.code).toBe('SMS_UNAVAILABLE');
    await request(app).post(`${api}/verify-phone`).send({ phone, code: '123456' }).expect(503);
    expect(testOutbox).toHaveLength(0);
    // Email sign-up is unaffected.
    await signUp(app);
  });

  it('saves a profile mobile number as unverified, without a code, while SMS is off', async () => {
    process.env.SMS_PROVIDER = 'disabled';
    resetEnvCache();
    const app = makeApp();
    const { token } = await signUp(app, { phone: null });
    await signUp(app, { phone: '01912345678' });
    const res = await request(app)
      .post('/api/v1/users/me/phone')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '01812345678' })
      .expect(200);
    expect(res.body).toMatchObject({ sent: false, saved: true });
    expect(res.body.user).toMatchObject({ phone: '01812345678', phoneVerified: false });
    expect(testOutbox).toHaveLength(0);
    // Still refused when the number belongs to another account.
    const taken = await request(app)
      .post('/api/v1/users/me/phone')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '01912345678' })
      .expect(409);
    expect(taken.body.error.code).toBe('PHONE_IN_USE');
    // An unverified number cannot be used to sign in.
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: '01812345678', password: PASSWORD })
      .expect(401);
  });

  it('defaults to no SMS provider, so the server needs no SMS settings', () => {
    delete process.env.SMS_PROVIDER;
    resetEnvCache();
    expect(getEnv().SMS_PROVIDER).toBe('disabled');
  });
});

describe('production configuration', () => {
  const saved = {};
  const setEnv = (vars) => {
    for (const [k, v] of Object.entries(vars)) {
      if (!(k in saved)) saved[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetEnvCache();
  };
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
      delete saved[k];
    }
    resetEnvCache();
  });

  const prodBase = {
    NODE_ENV: 'production',
    SMS_PROVIDER: undefined,
    MAIL_PROVIDER: undefined,
    PAYMENT_PROVIDER: 'sslcommerz',
    SSLCOMMERZ_STORE_ID: 'store',
    SSLCOMMERZ_STORE_PASSWD: 'secret',
  };

  it('refuses to start without an email provider', () => {
    setEnv({ ...prodBase, RESEND_API_KEY: undefined });
    expect(() => getEnv()).toThrow(/RESEND_API_KEY/);
  });

  it('passes the SMS and email checks with only RESEND_API_KEY and EMAIL_FROM set', () => {
    setEnv({
      ...prodBase,
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'ToLetBD <no-reply@toletbd.com>',
    });
    // The next production check (file storage) is what stops it here; nothing about SMS or email.
    expect(() => getEnv()).toThrow(/STORAGE_DRIVER/);
    expect(() => getEnv()).not.toThrow(/SMS|RESEND|EMAIL_FROM/);
  });

  it('refuses the development SMS and email printers in production', () => {
    setEnv({ ...prodBase, SMS_PROVIDER: 'console', RESEND_API_KEY: 're_test_key' });
    expect(() => getEnv()).toThrow(/SMS_PROVIDER=console/);
    setEnv({ SMS_PROVIDER: undefined, MAIL_PROVIDER: 'console' });
    expect(() => getEnv()).toThrow(/MAIL_PROVIDER=console/);
  });
});

describe('login', () => {
  it('uses one generic message for an unknown account and a wrong password', async () => {
    const app = makeApp();
    await signUp(app);
    const a = await request(app)
      .post(`${api}/login`)
      .send({ identifier: 'nobody@example.com', password: PASSWORD })
      .expect(401);
    const b = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: 'wrong1234' })
      .expect(401);
    expect(a.body.error).toEqual(b.body.error);
  });

  it('locks the account after 5 failed attempts', async () => {
    const app = makeApp();
    await signUp(app);
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post(`${api}/login`)
        .send({ identifier: email, password: 'wrong1234' })
        .expect(401);
    }
    const res = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(423);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('rejects NoSQL operator injection in credentials', async () => {
    const app = makeApp();
    await signUp(app);
    await request(app)
      .post(`${api}/login`)
      .send({ phone: { $gt: '' }, password: { $gt: '' } })
      .expect(400);
    await request(app)
      .post(`${api}/verify-email`)
      .send({ email: { $gt: '' }, code: { $gt: '' } })
      .expect(400);
  });

  it('still signs in existing accounts with a verified phone, in any common format', async () => {
    const app = makeApp();
    await signUp(app);
    await User.updateOne({ phone }, { $set: { phoneVerified: true } });
    await request(app)
      .post(`${api}/login`)
      .send({ phone: '+8801712345678', password: PASSWORD })
      .expect(200);
  });

  it('Admin Sign In refuses non-admin accounts without starting a session', async () => {
    const app = makeApp();
    await signUp(app, { accountType: 'owner' });
    const sessionsBefore = await RefreshToken.countDocuments();
    const res = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD, adminOnly: true })
      .expect(403);
    expect(res.body.error.code).toBe('NOT_ADMIN');
    expect(res.body.error.message).toMatch(/does not have admin privileges/);
    expect(res.body.accessToken).toBeUndefined();
    expect(res.body.challengeToken).toBeUndefined();
    expect(refreshCookie(res)).toBeFalsy();
    expect(await RefreshToken.countDocuments()).toBe(sessionsBefore);

    // A wrong password gets the usual generic error, so the check reveals nothing to a stranger.
    const wrong = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: 'wrong1234', adminOnly: true })
      .expect(401);
    expect(wrong.body.error.code).not.toBe('NOT_ADMIN');

    // The same account still signs in normally through the regular Sign In.
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
  });

  it('User / Owner tabs refuse the wrong kind of account without a session', async () => {
    const app = makeApp();
    await signUp(app, { phone, accountType: 'owner' });
    await signUp(app, { phone: '01912345678' });
    await createAdmin();
    const userEmail = emailFor('01912345678');
    const login = (identifier, expectedRole) =>
      request(app).post(`${api}/login`).send({ identifier, password: PASSWORD, expectedRole });
    const sessionsBefore = await RefreshToken.countDocuments();

    const ownerOnUser = await login(email, 'user').expect(403);
    expect(ownerOnUser.body.error).toMatchObject({
      code: 'WRONG_ACCOUNT_TYPE',
      message: 'This account is registered as a Property Owner. Please switch to Owner Sign In.',
    });
    const userOnOwner = await login(userEmail, 'owner').expect(403);
    expect(userOnOwner.body.error.message).toBe(
      'This account is registered as a User. Please switch to User Sign In.',
    );
    for (const tab of ['user', 'owner']) {
      const admin = await login('01811111111', tab).expect(403);
      expect(admin.body.error).toMatchObject({
        code: 'USE_ADMIN_SIGN_IN',
        message: 'Please use Admin Sign In.',
      });
    }
    expect(refreshCookie(ownerOnUser)).toBeFalsy();
    expect(await RefreshToken.countDocuments()).toBe(sessionsBefore);

    // A wrong password still gets the generic error: the tab reveals nothing to a stranger.
    const wrong = await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: 'wrong1234', expectedRole: 'user' })
      .expect(401);
    expect(wrong.body.error.code).not.toBe('WRONG_ACCOUNT_TYPE');

    // The right tab signs in.
    await login(email, 'owner').expect(200);
    await login(userEmail, 'user').expect(200);
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD, expectedRole: 'admin' })
      .expect(400);
  });

  it('Admin Sign In lets an admin continue to the two-factor step', async () => {
    const app = makeApp();
    await createAdmin();
    const res = await request(app)
      .post(`${api}/login`)
      .send({ identifier: '01811111111', password: PASSWORD, adminOnly: true })
      .expect(200);
    expect(res.body.twoFactorSetupRequired || res.body.twoFactorRequired).toBe(true);
    expect(res.body.challengeToken).toBeTruthy();
    expect(res.body.accessToken).toBeUndefined();
  });
});

describe('sessions', () => {
  it('protects /me', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    await request(app).get(`${api}/me`).expect(401);
    await request(app).get(`${api}/me`).set('Authorization', 'Bearer not-a-token').expect(401);
    const res = await request(app)
      .get(`${api}/me`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.user.email).toBe(email);
  });

  it('rotates refresh tokens and revokes the session family when an old token is reused', async () => {
    const app = makeApp();
    const { cookie: first } = await signUp(app);
    const r1 = await request(app).post(`${api}/refresh`).set('Cookie', first).expect(200);
    const second = refreshCookie(r1);
    expect(second).not.toBe(first);
    expect(r1.body.accessToken).toBeTruthy();

    // Later reuse of the first (already rotated) token = theft signal: the whole family is revoked.
    await RefreshToken.updateMany(
      { revokedReason: 'rotated' },
      { $set: { revokedAt: new Date(Date.now() - 60000) } },
    );
    await request(app).post(`${api}/refresh`).set('Cookie', first).expect(401);
    await request(app).post(`${api}/refresh`).set('Cookie', second).expect(401);
  });

  it('does not treat two tabs refreshing at the same moment as theft', async () => {
    const app = makeApp();
    const { cookie: first } = await signUp(app);
    const r1 = await request(app).post(`${api}/refresh`).set('Cookie', first).expect(200);
    // Second tab, same old cookie, a moment later: refused, but the session survives.
    await request(app).post(`${api}/refresh`).set('Cookie', first).expect(401);
    await request(app).post(`${api}/refresh`).set('Cookie', refreshCookie(r1)).expect(200);
  });

  it('logout revokes the refresh token', async () => {
    const app = makeApp();
    const { cookie } = await signUp(app);
    await request(app).post(`${api}/logout`).set('Cookie', cookie).expect(204);
    await request(app).post(`${api}/refresh`).set('Cookie', cookie).expect(401);
  });
});

describe('passwords', () => {
  it('resets the password with an emailed code and signs out every existing session', async () => {
    const app = makeApp();
    const { token, cookie } = await signUp(app);
    const forgot = await request(app).post(`${api}/password/forgot`).send({ email }).expect(200);
    expect(forgot.body.verification).toEqual({ expiresInSeconds: 600, cooldownSeconds: 60 });
    const code = lastEmailCode(email);
    expect(mailsTo(email).at(-1).subject).toMatch(/password reset/i);

    await request(app)
      .post(`${api}/password/reset`)
      .send({ email, code, newPassword: 'newpass456' })
      .expect(200);

    await request(app).get(`${api}/me`).set('Authorization', `Bearer ${token}`).expect(401);
    await request(app).post(`${api}/refresh`).set('Cookie', cookie).expect(401);
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(401);
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: email, password: 'newpass456' })
      .expect(200);
    // The code is used up.
    await request(app)
      .post(`${api}/password/reset`)
      .send({ email, code, newPassword: 'another789' })
      .expect(400);
  });

  it('answers forgot-password the same way for unknown and unconfirmed addresses, sending nothing', async () => {
    const app = makeApp();
    await register(app, { email: 'pending@example.com' }).expect(201);
    const before = testMailOutbox.length;
    const unknown = await request(app)
      .post(`${api}/password/forgot`)
      .send({ email: 'nobody@example.com' })
      .expect(200);
    const pending = await request(app)
      .post(`${api}/password/forgot`)
      .send({ email: 'pending@example.com' })
      .expect(200);
    expect(unknown.body).toEqual(pending.body);
    expect(testMailOutbox).toHaveLength(before);
  });

  it('does not accept a sign-up code as a password reset code', async () => {
    const app = makeApp();
    await register(app).expect(201);
    const signupCode = lastEmailCode(email);
    await User.updateOne({ email }, { $set: { emailVerified: true } });
    await request(app).post(`${api}/password/forgot`).send({ email }).expect(200);
    const reset = lastEmailCode(email);
    if (reset !== signupCode) {
      await request(app)
        .post(`${api}/password/reset`)
        .send({ email, code: signupCode, newPassword: 'newpass456' })
        .expect(400);
    }
  });

  it('changes the password when the current one is correct', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    await request(app)
      .post(`${api}/password/change`)
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'wrong1234', newPassword: 'newpass456' })
      .expect(400);
    const res = await request(app)
      .post(`${api}/password/change`)
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'newpass456' })
      .expect(200);
    expect(res.body.accessToken).toBeTruthy();
    await request(app).get(`${api}/me`).set('Authorization', `Bearer ${token}`).expect(401); // old token dead
    const user = await User.findOne({ email });
    expect(user.tokenVersion).toBe(1);
  });
});

describe('rate limiting', () => {
  it('limits repeated auth requests from one IP', async () => {
    const app = makeApp({ rateLimits: true });
    let last;
    for (let i = 0; i < 31; i += 1) {
      last = await request(app)
        .post(`${api}/login`)
        .send({ identifier: email, password: 'wrong1234' });
    }
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe('RATE_LIMITED');
  });

  it('limits code-sending requests from one IP to 20 an hour', async () => {
    const app = makeApp({ rateLimits: true });
    for (let i = 0; i < 20; i += 1) {
      await request(app)
        .post(`${api}/password/forgot`)
        .send({ email: `n${i}@example.com` })
        .expect(200);
    }
    const res = await request(app)
      .post(`${api}/password/forgot`)
      .send({ email: 'n20@example.com' })
      .expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});
