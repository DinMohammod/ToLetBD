import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { testOutbox } from '../src/providers/sms/index.js';
import { setTestMailFailure, testMailOutbox } from '../src/providers/mail/index.js';
import { EmailToken } from '../src/modules/auth/emailToken.model.js';
import { User } from '../src/modules/users/user.model.js';
import { Otp } from '../src/modules/auth/otp.model.js';
import { RefreshToken } from '../src/modules/auth/refreshToken.model.js';
import { PASSWORD, createAdmin, lastCode, makeApp, refreshCookie, signUp } from './helpers.js';

const api = '/api/v1/auth';
const phone = '01712345678';

describe('registration and phone verification', () => {
  it('registers without issuing a session, sends an OTP and never returns the password hash', async () => {
    const app = makeApp();
    const res = await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone: '+880 1712-345678', password: PASSWORD })
      .expect(201);
    expect(res.body.accessToken).toBeUndefined();
    expect(res.body.user.phone).toBe(phone); // normalised
    expect(res.body.user.phoneVerified).toBe(false);
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(lastCode(phone)).toMatch(/^\d{6}$/);
    const otp = await Otp.findOne({ phone });
    expect(otp.codeHash).not.toContain(lastCode(phone)); // stored hashed
  });

  it('does not allow choosing roles or admin at registration', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'X', phone, password: PASSWORD, roles: ['admin'] })
      .expect(400);
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'X', phone, password: PASSWORD, accountType: 'admin' })
      .expect(400);
  });

  it('registers an owner with the owner role', async () => {
    const { user } = await signUp(makeApp(), { accountType: 'owner' });
    expect(user.roles).toEqual(['user', 'owner']);
  });

  it('blocks login until the phone is verified', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone, password: PASSWORD })
      .expect(201);
    const res = await request(app)
      .post(`${api}/login`)
      .send({ phone, password: PASSWORD })
      .expect(403);
    expect(res.body.error.code).toBe('PHONE_NOT_VERIFIED');
  });

  it('verifies the phone, starts a session with an httpOnly cookie, and the code cannot be reused', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone, password: PASSWORD })
      .expect(201);
    const code = lastCode(phone);
    const res = await request(app).post(`${api}/verify-phone`).send({ phone, code }).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = [].concat(res.headers['set-cookie']).find((c) => c.startsWith('pp_rt='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    await request(app).post(`${api}/verify-phone`).send({ phone, code }).expect(400);
  });

  it('kills a code after 5 wrong attempts', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone, password: PASSWORD })
      .expect(201);
    const code = lastCode(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const r = await request(app)
        .post(`${api}/verify-phone`)
        .send({ phone, code: wrong })
        .expect(400);
      expect(r.body.error.code).toBe('OTP_INVALID');
    }
    const res = await request(app).post(`${api}/verify-phone`).send({ phone, code }).expect(429);
    expect(res.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
  });

  it('rejects registering a phone that is already verified', async () => {
    const app = makeApp();
    await signUp(app);
    const res = await request(app)
      .post(`${api}/register`)
      .send({ name: 'Other', phone, password: 'other1234' })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

describe('OTP requests', () => {
  it('answers the same way for unknown numbers and sends nothing', async () => {
    const app = makeApp();
    const res = await request(app)
      .post(`${api}/otp/request`)
      .send({ phone: '01999999999', purpose: 'reset_password' })
      .expect(200);
    expect(res.body.message).toMatch(/If this number/);
    expect(testOutbox).toHaveLength(0);
  });

  it('enforces a resend cooldown', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Rahim', phone, password: PASSWORD })
      .expect(201);
    const res = await request(app)
      .post(`${api}/otp/request`)
      .send({ phone, purpose: 'verify_phone' })
      .expect(429);
    expect(res.body.error.code).toBe('OTP_COOLDOWN');
  });
});

describe('login', () => {
  it('uses one generic message for unknown phone and wrong password', async () => {
    const app = makeApp();
    await signUp(app);
    const a = await request(app)
      .post(`${api}/login`)
      .send({ phone: '01999999999', password: PASSWORD })
      .expect(401);
    const b = await request(app)
      .post(`${api}/login`)
      .send({ phone, password: 'wrong1234' })
      .expect(401);
    expect(a.body.error).toEqual(b.body.error);
  });

  it('locks the account after 5 failed attempts', async () => {
    const app = makeApp();
    await signUp(app);
    for (let i = 0; i < 5; i += 1) {
      await request(app).post(`${api}/login`).send({ phone, password: 'wrong1234' }).expect(401);
    }
    const res = await request(app)
      .post(`${api}/login`)
      .send({ phone, password: PASSWORD })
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
  });

  it('accepts the phone in any common format', async () => {
    const app = makeApp();
    await signUp(app);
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
      .send({ identifier: phone, password: PASSWORD, adminOnly: true })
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
      .send({ identifier: phone, password: 'wrong1234', adminOnly: true })
      .expect(401);
    expect(wrong.body.error.code).not.toBe('NOT_ADMIN');

    // The same account still signs in normally through the regular Sign In.
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: phone, password: PASSWORD })
      .expect(200);
  });

  it('User / Owner tabs refuse the wrong kind of account without a session', async () => {
    const app = makeApp();
    await signUp(app, { phone, accountType: 'owner' });
    await signUp(app, { phone: '01912345678' });
    await createAdmin();
    const login = (identifier, expectedRole) =>
      request(app).post(`${api}/login`).send({ identifier, password: PASSWORD, expectedRole });
    const sessionsBefore = await RefreshToken.countDocuments();

    const ownerOnUser = await login(phone, 'user').expect(403);
    expect(ownerOnUser.body.error).toMatchObject({
      code: 'WRONG_ACCOUNT_TYPE',
      message: 'This account is registered as a Property Owner. Please switch to Owner Sign In.',
    });
    const userOnOwner = await login('01912345678', 'owner').expect(403);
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
      .send({ identifier: phone, password: 'wrong1234', expectedRole: 'user' })
      .expect(401);
    expect(wrong.body.error.code).not.toBe('WRONG_ACCOUNT_TYPE');

    // The right tab signs in.
    await login(phone, 'owner').expect(200);
    await login('01912345678', 'user').expect(200);
    await request(app)
      .post(`${api}/login`)
      .send({ identifier: phone, password: PASSWORD, expectedRole: 'admin' })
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
    expect(res.body.user.phone).toBe(phone);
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
  it('resets the password with an OTP and signs out every existing session', async () => {
    const app = makeApp();
    const { token, cookie } = await signUp(app);
    // Let the verification code's resend cooldown pass.
    await Otp.updateMany({}, { $set: { createdAt: new Date(Date.now() - 120000) } });
    await request(app)
      .post(`${api}/otp/request`)
      .send({ phone, purpose: 'reset_password' })
      .expect(200);
    await request(app)
      .post(`${api}/password/reset`)
      .send({ phone, code: lastCode(phone), newPassword: 'newpass456' })
      .expect(200);

    await request(app).get(`${api}/me`).set('Authorization', `Bearer ${token}`).expect(401);
    await request(app).post(`${api}/refresh`).set('Cookie', cookie).expect(401);
    await request(app).post(`${api}/login`).send({ phone, password: PASSWORD }).expect(401);
    await request(app).post(`${api}/login`).send({ phone, password: 'newpass456' }).expect(200);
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
    const user = await User.findOne({ phone });
    expect(user.tokenVersion).toBe(1);
  });
});

describe('rate limiting', () => {
  it('limits repeated auth requests from one IP', async () => {
    const app = makeApp({ rateLimits: true });
    let last;
    for (let i = 0; i < 31; i += 1) {
      last = await request(app).post(`${api}/login`).send({ phone, password: 'wrong1234' });
    }
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('email and phone auth', () => {
  it('registers with email only, sends verification link, blocks unverified login, and verifies once', async () => {
    const app = makeApp();
    await User.syncIndexes();
    const first = await request(app)
      .post(`${api}/register`)
      .send({ name: 'Sadia', email: 'Sadia@Example.com', password: PASSWORD })
      .expect(201);
    expect(first.body.accessToken).toBeUndefined();
    expect(first.headers['set-cookie']).toBeUndefined();
    expect(first.body.next).toBe('verify_email');
    expect(first.body.user.email).toBe('sadia@example.com');
    expect(first.body.user.emailVerified).toBe(false);
    expect(first.body.user.phone).toBeUndefined();
    expect(testOutbox).toHaveLength(0);
    expect(testMailOutbox).toHaveLength(1);

    const verifyUrl = new URL(testMailOutbox[0].verifyUrl);
    const token = verifyUrl.searchParams.get('token');
    expect(token).toBeTruthy();

    // Unverified email-only login fails with standard invalid credentials (no email-verification prompt).
    const blocked = await request(app)
      .post(`${api}/login`)
      .send({ identifier: 'sadia@example.com', password: PASSWORD })
      .expect(401);
    expect(blocked.body.error.code).toBe('INVALID_CREDENTIALS');

    // Invalid token is rejected.
    const bad = await request(app)
      .post(`${api}/verify-email`)
      .send({ token: 'x'.repeat(32) })
      .expect(400);
    expect(bad.body.error.code).toBe('EMAIL_TOKEN_INVALID');

    // Second email-only user must not collide on missing phone (partial unique index).
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Nadia', email: 'nadia@example.com', password: PASSWORD })
      .expect(201);

    // Valid token activates the account and cannot be reused.
    const verified = await request(app).post(`${api}/verify-email`).send({ token }).expect(200);
    expect(verified.body.message).toMatch(/confirmed/i);
    await request(app).post(`${api}/verify-email`).send({ token }).expect(400);

    // Duplicate verified email rejected.
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Dup', email: 'sadia@example.com', password: PASSWORD })
      .expect(409);

    // Resend is enumeration-safe for unknown emails.
    await request(app)
      .post(`${api}/email/resend`)
      .send({ email: 'unknown@example.com' })
      .expect(200);
    expect(testMailOutbox).toHaveLength(2);

    // Login with verified email via identifier.
    const login = await request(app)
      .post(`${api}/login`)
      .send({ identifier: 'sadia@example.com', password: PASSWORD })
      .expect(200);
    expect(login.body.accessToken).toBeTruthy();
  });

  it('requires either an email or a phone number when registering', async () => {
    const app = makeApp();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'NoContact', password: PASSWORD })
      .expect(400);
  });

  it('registers with both email and phone and logs in with either identifier', async () => {
    const app = makeApp();
    await User.syncIndexes();
    await request(app)
      .post(`${api}/register`)
      .send({ name: 'Dual User', email: 'dual@example.com', phone, password: PASSWORD })
      .expect(201);
    const code = lastCode(phone);
    await request(app).post(`${api}/verify-phone`).send({ phone, code }).expect(200);

    const byEmail = await request(app)
      .post(`${api}/login`)
      .send({ identifier: 'DUAL@example.com', password: PASSWORD })
      .expect(200);
    expect(byEmail.body.user.email).toBe('dual@example.com');

    const byPhone = await request(app)
      .post(`${api}/login`)
      .send({ identifier: '+880 1712-345678', password: PASSWORD })
      .expect(200);
    expect(byPhone.body.user.phone).toBe(phone);
  });

  it('rejects invalid emails without creating records and rolls back on mail-send failure', async () => {
    const app = makeApp();
    await User.syncIndexes();

    for (const badEmail of ['not-an-email', 'user@localhost', 'bad..dot@gmail.com']) {
      await request(app)
        .post(`${api}/register`)
        .send({ name: 'Bad', email: badEmail, password: PASSWORD })
        .expect(400);
    }
    expect(await User.countDocuments()).toBe(0);
    expect(await EmailToken.countDocuments()).toBe(0);
    expect(testMailOutbox).toHaveLength(0);

    setTestMailFailure(new Error('SMTP rejected'));
    const failed = await request(app)
      .post(`${api}/register`)
      .send({ name: 'Fail User', email: 'fail@example.com', password: PASSWORD })
      .expect(502);
    expect(failed.body.error.message).toMatch(/could not send/i);
    expect(await User.countDocuments({ email: 'fail@example.com' })).toBe(0);
    expect(await EmailToken.countDocuments({ email: 'fail@example.com' })).toBe(0);
  });
});
