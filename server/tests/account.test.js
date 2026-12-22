import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Otp } from '../src/modules/auth/otp.model.js';
import { PhoneChangeQuota } from '../src/modules/users/phoneChangeQuota.model.js';
import { testOutbox } from '../src/providers/sms/index.js';
import { PASSWORD, lastCode, makeApp, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

describe('changing the sign-in mobile number', () => {
  it('needs a code sent to the new number, then signs in with it', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    await signUp(app, { phone: '01912345678' });

    await auth(request(app).post(`${API}/users/me/phone`), u.token)
      .send({ phone: '12345' })
      .expect(400);
    await auth(request(app).post(`${API}/users/me/phone`), u.token)
      .send({ phone: '01712345678' })
      .expect(400);
    const taken = await auth(request(app).post(`${API}/users/me/phone`), u.token)
      .send({ phone: '01912345678' })
      .expect(409);
    expect(taken.body.error.code).toBe('PHONE_IN_USE');

    const sent = await auth(request(app).post(`${API}/users/me/phone`), u.token)
      .send({ phone: '+8801812345678' })
      .expect(200);
    expect(sent.body).toMatchObject({ sent: true, phone: '01812345678' });
    // Nothing changes until the code is confirmed.
    const before = await auth(request(app).get(`${API}/users/me`), u.token).expect(200);
    expect(before.body.user.phone).toBe('01712345678');

    await auth(request(app).post(`${API}/users/me/phone/verify`), u.token)
      .send({ phone: '01812345678', code: '000000' })
      .expect(400);
    const done = await auth(request(app).post(`${API}/users/me/phone/verify`), u.token)
      .send({ phone: '01812345678', code: lastCode('01812345678') })
      .expect(200);
    expect(done.body.user).toMatchObject({ phone: '01812345678', phoneVerified: true });

    await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: '01812345678', password: PASSWORD })
      .expect(200);
    await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: '01712345678', password: PASSWORD })
      .expect(401);
    // A code can't be reused.
    await auth(request(app).post(`${API}/users/me/phone/verify`), u.token)
      .send({ phone: '01812345678', code: lastCode('01812345678') })
      .expect(400);
  });

  it('requires sign-in', async () => {
    const app = makeApp();
    await request(app).post(`${API}/users/me/phone`).send({ phone: '01812345678' }).expect(401);
  });
});

describe('owner contact numbers', () => {
  it('saves contact and WhatsApp numbers for owners only', async () => {
    const app = makeApp();
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const u = await signUp(app, { phone: '01912345678' });
    const body = { contactPhone: '01711112222', whatsappPhone: '01711112222' };
    await auth(request(app).patch(`${API}/users/me/contact`), u.token)
      .send(body)
      .expect(403);
    const res = await auth(request(app).patch(`${API}/users/me/contact`), o.token)
      .send(body)
      .expect(200);
    expect(res.body.user).toMatchObject(body);
    await auth(request(app).patch(`${API}/users/me/contact`), o.token)
      .send({ ...body, whatsappPhone: '0171' })
      .expect(400);
  });
});

describe('number-change rate limits', () => {
  afterEach(() => vi.useRealTimers());
  const send = (app, tok, phone) =>
    auth(request(app).post(`${API}/users/me/phone`), tok).send({ phone });

  it('caps codes and different numbers per account per day, before any SMS is sent', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    let now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now });
    const later = () => {
      now += 61 * 1000; // past the per-number 60 s cooldown
      vi.setSystemTime(now);
    };

    for (const phone of ['01811111111', '01822222222', '01833333333']) {
      await send(app, u.token, phone).expect(200);
    }
    const smsBefore = testOutbox.length;
    const fourth = await send(app, u.token, '01844444444').expect(429);
    expect(fourth.body.error).toMatchObject({
      code: 'OTP_DAILY_LIMIT',
      message: expect.stringMatching(/too many different numbers/),
    });
    expect(testOutbox.length).toBe(smsBefore); // nothing sent

    // A number already tried today can still get a resend, up to 5 codes in total.
    later();
    await send(app, u.token, '01811111111').expect(200);
    later();
    await send(app, u.token, '01811111111').expect(200);
    later();
    const sixth = await send(app, u.token, '01811111111').expect(429);
    expect(sixth.body.error.message).toMatch(/too many codes today/);

    // Saved in the database: a fresh server (e.g. after a restart) still refuses.
    const restarted = makeApp();
    later();
    await send(restarted, u.token, '01822222222').expect(429);

    // The confirm step still works for a code already sent.
    await auth(request(restarted).post(`${API}/users/me/phone/verify`), u.token)
      .send({ phone: '01811111111', code: lastCode('01811111111') })
      .expect(200);
  });

  it('keeps the per-number cooldown', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    await send(app, u.token, '01811111111').expect(200);
    const again = await send(app, u.token, '01811111111').expect(429);
    expect(again.body.error.code).toBe('OTP_COOLDOWN');
  });

  it('limits requests per account and per IP, and confirm attempts per account', async () => {
    const app = makeApp({ rateLimits: true });
    const [a, b, c] = [
      await signUp(app, { phone: '01712345678' }),
      await signUp(app, { phone: '01912345678' }),
      await signUp(app, { phone: '01612345678' }),
    ];
    // Per account: 5 send requests an hour (counted even when invalid).
    for (let i = 0; i < 5; i += 1) await send(app, a.token, 'bad').expect(400);
    const blocked = await send(app, a.token, 'bad').expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    // Per IP: 10 send requests an hour across accounts (a already used 5 + 1 refused).
    for (let i = 0; i < 4; i += 1) await send(app, b.token, 'bad').expect(400);
    await send(app, c.token, 'bad').expect(429);

    // Confirm: 10 attempts per 15 minutes per account.
    const verify = () =>
      auth(request(app).post(`${API}/users/me/phone/verify`), b.token).send({
        phone: '01811111111',
        code: '000000',
      });
    for (let i = 0; i < 10; i += 1) expect((await verify()).status).not.toBe(429);
    expect((await verify()).status).toBe(429);
  });
});

describe('number-change quota: concurrency, privacy and account scoping', () => {
  afterEach(() => vi.useRealTimers());
  const send = (app, tok, phone) =>
    auth(request(app).post(`${API}/users/me/phone`), tok).send({ phone });
  const verify = (app, tok, phone, code) =>
    auth(request(app).post(`${API}/users/me/phone/verify`), tok).send({ phone, code });
  const quotaOf = (userId) => PhoneChangeQuota.findOne({ user: userId }).lean();
  const numbers = (n) => Array.from({ length: n }, (_, i) => `0181111111${i}`);

  it('lets only 3 of 10 simultaneous sends to different numbers through', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    const smsBefore = testOutbox.length;
    const res = await Promise.all(numbers(10).map((p) => send(app, u.token, p)));
    const codes = res.map((r) => r.status);
    expect(codes.filter((c) => c === 200)).toHaveLength(3);
    expect(codes.filter((c) => c === 429)).toHaveLength(7);
    expect(
      res.filter((r) => r.status === 429).every((r) => r.body.error.code === 'OTP_DAILY_LIMIT'),
    ).toBe(true);
    expect((await quotaOf(u.user.id)).sends).toHaveLength(3);
    expect(testOutbox.length - smsBefore).toBe(3);
  });

  it('never records more than 5 sends, even when requests race', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    let now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now });
    const smsBefore = testOutbox.length;
    const three = numbers(3);
    const round1 = await Promise.all(three.map((p) => send(app, u.token, p)));
    expect(round1.every((r) => r.status === 200)).toBe(true);
    now += 61 * 1000;
    vi.setSystemTime(now);
    const round2 = await Promise.all(three.map((p) => send(app, u.token, p)));
    expect(round2.filter((r) => r.status === 200)).toHaveLength(2);
    expect(round2.filter((r) => r.status === 429)).toHaveLength(1);
    expect((await quotaOf(u.user.id)).sends).toHaveLength(5);
    expect(testOutbox.length - smsBefore).toBe(5);
  });

  it('keeps the daily cap across restarts, while memory limits reset', async () => {
    const plain = makeApp();
    const u = await signUp(plain, { phone: '01712345678' });
    for (const p of numbers(3)) await send(plain, u.token, p).expect(200);

    // Hit the in-memory per-account request limit on one app instance.
    const limited = makeApp({ rateLimits: true });
    for (let i = 0; i < 5; i += 1) await send(limited, u.token, 'bad').expect(400);
    expect((await send(limited, u.token, 'bad').expect(429)).body.error.code).toBe('RATE_LIMITED');

    // A fresh instance (as after a restart): the memory limit is gone, the database cap is not.
    const restarted = makeApp({ rateLimits: true });
    const res = await send(restarted, u.token, '01844444444').expect(429);
    expect(res.body.error.code).toBe('OTP_DAILY_LIMIT');
  });

  it('turns away the 11th confirm before the code is checked', async () => {
    const app = makeApp({ rateLimits: true });
    const u = await signUp(app, { phone: '01712345678' });
    await send(app, u.token, '01811111110').expect(200);
    for (let i = 0; i < 10; i += 1) await verify(app, u.token, 'bad', '1').expect(400);
    const blocked = await verify(app, u.token, '01811111110', '000000').expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    const otp = await Otp.findOne({ phone: '01811111110', user: u.user.id }).lean();
    expect(otp.attempts).toBe(0);
  });

  it('ties codes to the account that asked for them', async () => {
    const app = makeApp();
    const a = await signUp(app, { phone: '01712345678' });
    const b = await signUp(app, { phone: '01912345678' });
    let now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now });
    const n = '01811111110';
    await send(app, a.token, n).expect(200);
    const codeForA = lastCode(n);

    // B can't use A's code, and the failed try doesn't touch A's code.
    expect((await verify(app, b.token, n, codeForA).expect(400)).body.error.code).toBe(
      'OTP_EXPIRED',
    );
    // B asking for its own code for the same number doesn't cancel A's.
    now += 61 * 1000;
    vi.setSystemTime(now);
    await send(app, b.token, n).expect(200);
    const aCode = await Otp.findOne({ phone: n, user: a.user.id }).lean();
    expect(aCode.consumedAt).toBeUndefined();
    expect(aCode.attempts).toBe(0);

    await verify(app, a.token, n, codeForA).expect(200);
  });

  it('releases only its own reservation when refused before sending', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    await send(app, u.token, '01811111110').expect(200);
    const first = (await quotaOf(u.user.id)).sends[0];
    const smsBefore = testOutbox.length;
    const cooldown = await send(app, u.token, '01811111110').expect(429);
    expect(cooldown.body.error.code).toBe('OTP_COOLDOWN');
    expect(testOutbox.length).toBe(smsBefore);
    const after = (await quotaOf(u.user.id)).sends;
    expect(after).toHaveLength(1);
    expect(after[0].rid).toBe(first.rid);
  });

  it('sends no SMS when a request limit refuses', async () => {
    const app = makeApp({ rateLimits: true });
    const u = await signUp(app, { phone: '01712345678' });
    await send(app, u.token, '01811111110').expect(200);
    for (let i = 0; i < 4; i += 1) await send(app, u.token, 'bad').expect(400);
    const smsBefore = testOutbox.length;
    expect((await send(app, u.token, '01811111111').expect(429)).body.error.code).toBe(
      'RATE_LIMITED',
    );
    expect(testOutbox.length).toBe(smsBefore);
  });

  it('stores no phone numbers and counts one number in any format once', async () => {
    const app = makeApp();
    const u = await signUp(app, { phone: '01712345678' });
    let now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now });
    await send(app, u.token, '01811111110').expect(200);
    now += 61 * 1000;
    vi.setSystemTime(now);
    await send(app, u.token, '+8801811111110').expect(200);
    const quota = await quotaOf(u.user.id);
    expect(quota.sends).toHaveLength(2);
    expect(new Set(quota.sends.map((x) => x.phoneHash)).size).toBe(1);
    expect(quota.sends[0].phoneHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(quota)).not.toMatch(/1811111110/);
  });
});
