import request from 'supertest';
import sharp from 'sharp';
import { authenticator } from 'otplib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { User } from '../src/modules/users/user.model.js';
import { PASSWORD, createAdmin, makeApp, signUp } from './helpers.js';

const adminPhone = '01811111111';

/** Runs the full admin sign-in: password, then 2FA setup on first login. Returns access token and secret. */
async function adminLogin(app) {
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ phone: adminPhone, password: PASSWORD })
    .expect(200);
  expect(login.body.twoFactorSetupRequired).toBe(true);
  expect(login.body.accessToken).toBeUndefined();
  const setup = await request(app)
    .post('/api/v1/auth/2fa/setup')
    .send({ challengeToken: login.body.challengeToken })
    .expect(200);
  const enable = await request(app)
    .post('/api/v1/auth/2fa/enable')
    .send({
      challengeToken: login.body.challengeToken,
      code: authenticator.generate(setup.body.secret),
    })
    .expect(200);
  return { token: enable.body.accessToken, secret: setup.body.secret };
}

afterEach(() => vi.useRealTimers());

describe('roles', () => {
  it('keeps normal users out of admin routes', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    const res = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await request(app).get('/api/v1/admin/users').expect(401);
  });

  it('fixes the account type at sign-up: no switching to owner later', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    const res = await request(app)
      .post('/api/v1/users/me/become-owner')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.error).toMatchObject({
      code: 'ROLE_LOCKED',
      message:
        'Account role cannot be changed after registration. Please create a new account for a different role.',
    });
    const me = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.roles).toEqual(['user']);
    expect(await AuditLog.countDocuments({ action: 'user.became_owner' })).toBe(0);

    // Sign-up saves the chosen type; only user and owner can be chosen.
    const owner = await signUp(app, { phone: '01912345678', accountType: 'owner' });
    expect(owner.user.roles).toEqual(['user', 'owner']);
    for (const accountType of ['admin', 'agent']) {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Someone Else', phone: '01612345678', password: 'secret123', accountType })
        .expect(400);
    }
  });

  it('uploads, serves, validates, and removes a user profile avatar', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    const imgBuf = await sharp({
      create: { width: 80, height: 80, channels: 3, background: '#0f766e' },
    })
      .jpeg()
      .toBuffer();

    await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', Buffer.from('not-an-image'), {
        filename: 'x.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    const up = await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', imgBuf, { filename: 'me.jpg', contentType: 'image/jpeg' })
      .expect(200);
    expect(up.body.user.avatarUrl).toMatch(/^\/api\/v1\/media\/avatars\/[a-f0-9]{32}\.webp$/);
    expect(up.body.user.avatarStorageKey).toBeUndefined();

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.user.avatarUrl).toBe(up.body.user.avatarUrl);

    const served = await request(app).get(up.body.user.avatarUrl).expect(200);
    expect(served.headers['content-type']).toMatch(/^image\/webp/);

    const del = await request(app)
      .delete('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(del.body.user.avatarUrl).toBeNull();
  });
});

describe('admin two-factor login', () => {
  it('requires 2FA setup on first login, then a fresh code on later logins, and rejects replayed codes', async () => {
    const app = makeApp();
    await createAdmin();
    const { token, secret } = await adminLogin(app);
    expect(token).toBeTruthy();

    const usedCode = authenticator.generate(secret);
    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: PASSWORD })
      .expect(200);
    expect(login2.body.twoFactorRequired).toBe(true);
    // Same 30-second code as the one just used: replay, rejected.
    await request(app)
      .post('/api/v1/auth/2fa/verify')
      .send({ challengeToken: login2.body.challengeToken, code: usedCode })
      .expect(400);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31000 });
    const res = await request(app)
      .post('/api/v1/auth/2fa/verify')
      .send({ challengeToken: login2.body.challengeToken, code: authenticator.generate(secret) })
      .expect(200);
    expect(res.body.accessToken).toBeTruthy();

    const stored = await User.findOne({ phone: adminPhone }).select('+twoFactor.secretEnc');
    expect(stored.twoFactor.secretEnc).not.toContain(secret); // encrypted at rest
  });

  it('returns the same secret when setup is requested twice', async () => {
    const app = makeApp();
    await createAdmin();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: PASSWORD })
      .expect(200);
    const body = { challengeToken: login.body.challengeToken };
    const setup = () => request(app).post('/api/v1/auth/2fa/setup').send(body).expect(200);
    const [a, b] = await Promise.all([setup(), setup()]); // simultaneous
    const c = await setup(); // later
    expect(b.body.secret).toBe(a.body.secret);
    expect(c.body.secret).toBe(a.body.secret);
  });

  it('rejects an access attempt with a challenge token instead of a session', async () => {
    const app = makeApp();
    await createAdmin();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: PASSWORD })
      .expect(200);
    await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${login.body.challengeToken}`)
      .expect(401);
  });
});

describe('admin user management', () => {
  it('lists users, changes roles and suspends accounts, all audited', async () => {
    const app = makeApp();
    await createAdmin();
    const { token: adminToken } = await adminLogin(app);
    const { token: userToken, user } = await signUp(app, { accountType: 'owner' });

    const list = await request(app)
      .get('/api/v1/admin/users?search=Rahim')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].passwordHash).toBeUndefined();

    const roles = await request(app)
      .patch(`/api/v1/admin/users/${user.id}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roles: ['owner', 'agent'], reason: 'Verified agency' })
      .expect(200);
    expect(roles.body.user.roles).toEqual(['user', 'owner', 'agent']);
    // Role change signs the user out so the new permissions apply immediately.
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(401);

    await request(app)
      .patch(`/api/v1/admin/users/${user.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended', reason: 'Fraud report' })
      .expect(200);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: user.email, password: PASSWORD })
      .expect(403);
    expect(login.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const logs = await request(app)
      .get('/api/v1/admin/audit-logs?action=admin.user_status_changed')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(logs.body.items[0].meta.reason).toBe('Fraud report');
    expect(JSON.stringify(logs.body)).not.toContain(user.phone);
  });

  it('keeps the account type (seeker/owner) permanent, while admin can still be managed', async () => {
    const app = makeApp();
    await createAdmin();
    const { token: adminToken } = await adminLogin(app);
    const seeker = await signUp(app, { phone: '01712345670' });
    const owner = await signUp(app, { phone: '01712345671', accountType: 'owner' });
    const setRoles = (id, roles) =>
      request(app)
        .patch(`/api/v1/admin/users/${id}/roles`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ roles, reason: 'Account review' });

    for (const [id, roles] of [
      [seeker.user.id, ['owner']], // seeker -> owner
      [seeker.user.id, ['agent']], // seeker -> agent (owner side)
      [owner.user.id, ['user']], // owner -> seeker
      [owner.user.id, ['agent']], // dropping the owner role
    ]) {
      const res = await setRoles(id, roles).expect(403);
      expect(res.body.error).toMatchObject({
        code: 'ROLE_LOCKED',
        message: 'Account type (user/owner) is permanent and cannot be changed.',
      });
    }
    // Nothing changed, and nobody was signed out.
    expect((await User.findById(seeker.user.id)).roles).toEqual(['user']);
    expect((await User.findById(owner.user.id)).roles).toEqual(['user', 'owner']);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${seeker.token}`)
      .expect(200);

    // Admin privileges stay manageable on either account type.
    const promoted = await setRoles(seeker.user.id, ['admin']).expect(200);
    expect(promoted.body.user.roles).toEqual(['user', 'admin']);
    await setRoles(seeker.user.id, ['user']).expect(200);
    await setRoles(owner.user.id, ['owner', 'admin']).expect(200);
  });

  it('stops an admin from removing their own admin role or suspending themselves', async () => {
    const app = makeApp();
    const admin = await createAdmin();
    const { token } = await adminLogin(app);
    await request(app)
      .patch(`/api/v1/admin/users/${admin.id}/roles`)
      .set('Authorization', `Bearer ${token}`)
      .send({ roles: ['user'], reason: 'test' })
      .expect(400);
    await request(app)
      .patch(`/api/v1/admin/users/${admin.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'suspended', reason: 'test' })
      .expect(400);
  });

  it('returns 404 for invalid user ids', async () => {
    const app = makeApp();
    await createAdmin();
    const { token } = await adminLogin(app);
    await request(app)
      .get('/api/v1/admin/users/not-an-id')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });
});

describe('audit log', () => {
  it('cannot be edited or deleted through the model', async () => {
    const entry = await AuditLog.create({ action: 'test.action' });
    await expect(AuditLog.updateOne({ _id: entry._id }, { action: 'changed' })).rejects.toThrow(
      /immutable/,
    );
    await expect(AuditLog.deleteOne({ _id: entry._id })).rejects.toThrow(/immutable/);
  });
});

describe('health', () => {
  it('reports database status', async () => {
    const res = await request(makeApp()).get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(makeApp()).get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
