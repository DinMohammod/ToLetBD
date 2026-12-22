import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getEnv, resetEnvCache } from '../src/config/env.js';
import { removeListingPhoto, saveListingPhoto, saveUserAvatar } from '../src/lib/storage/index.js';
import { getMailProvider, parseSender } from '../src/providers/mail/index.js';
import { makeApp } from './helpers.js';

let saved;
beforeEach(() => {
  saved = { ...process.env };
});
afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
  resetEnvCache();
  vi.unstubAllGlobals();
});

/** The settings a live server needs anyway, so each check below tests only its own rule. */
const live = (extra = {}) => {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    SMS_PROVIDER: 'disabled',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'ToLetBD <no-reply@example.com>',
    PAYMENT_PROVIDER: 'sslcommerz',
    SSLCOMMERZ_STORE_ID: 'store',
    SSLCOMMERZ_STORE_PASSWD: 'pass',
    STORAGE_DRIVER: 'cloudinary',
    CLOUDINARY_CLOUD_NAME: 'demo',
    CLOUDINARY_API_KEY: '123',
    CLOUDINARY_API_SECRET: 'secret',
    ...extra,
  });
  resetEnvCache();
  return () => getEnv();
};

describe('live and test-site settings', () => {
  it('accepts a complete live setup', () => {
    expect(live()().APP_ENV).toBe('production');
  });

  it('refuses the mock payment page and disk photos on the live site', () => {
    expect(live({ PAYMENT_PROVIDER: 'mock' })).toThrow(/PAYMENT_PROVIDER=mock is not allowed/);
    expect(live({ STORAGE_DRIVER: 'local' })).toThrow(/STORAGE_DRIVER=local is not allowed/);
  });

  it('allows them on a test site (APP_ENV=staging), keeping the other rules', () => {
    const env = live({ APP_ENV: 'staging', PAYMENT_PROVIDER: 'mock', STORAGE_DRIVER: 'local' })();
    expect(env.APP_ENV).toBe('staging');
    // Email and SMS rules still apply on a test site.
    expect(live({ APP_ENV: 'staging', RESEND_API_KEY: '', MAIL_PROVIDER: 'console' })).toThrow(
      /Email delivery is not configured/,
    );
    expect(live({ APP_ENV: 'staging', SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER=console/);
  });

  it('needs all three Cloudinary settings', () => {
    expect(live({ CLOUDINARY_API_SECRET: '' })).toThrow(
      /CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY/,
    );
  });
});

describe('test-site mode', () => {
  it('tells the web app whether this is a demo copy', async () => {
    const res = await request(makeApp()).get('/api/v1/site').expect(200);
    expect(res.body).toEqual({ demo: false });
    expect(res.headers['x-robots-tag']).toBeUndefined();

    process.env.APP_ENV = 'staging';
    resetEnvCache();
    const demo = await request(makeApp()).get('/api/v1/site').expect(200);
    expect(demo.body).toEqual({ demo: true });
    expect(demo.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  it('keeps crawlers off the served site', async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'tolet-demo-dist-'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<html><head></head><body></body></html>');
    fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *\nAllow: /\n');
    try {
      Object.assign(process.env, { CLIENT_DIST_DIR: dist, APP_ENV: 'staging' });
      resetEnvCache();
      const app = makeApp();
      const robots = await request(app).get('/robots.txt').expect(200);
      expect(robots.text).toContain('Disallow: /');
      const home = await request(app).get('/').set('Accept', 'text/html').expect(200);
      expect(home.text).toContain('<meta name="robots" content="noindex, nofollow">');

      process.env.APP_ENV = 'production';
      resetEnvCache();
      const liveSite = makeApp();
      expect((await request(liveSite).get('/robots.txt').expect(200)).text).toContain('Allow: /');
      const liveHome = await request(liveSite).get('/').set('Accept', 'text/html').expect(200);
      expect(liveHome.text).not.toContain('noindex');
    } finally {
      fs.rmSync(dist, { recursive: true, force: true });
    }
  });

  it('lets the site load Cloudinary photos and map tiles', async () => {
    const res = await request(makeApp()).get('/api/v1/site').expect(200);
    const csp = res.headers['content-security-policy'];
    expect(csp).toMatch(/img-src [^;]*https:\/\/res\.cloudinary\.com/);
    expect(csp).toMatch(/img-src [^;]*https:\/\/tile\.openstreetmap\.org/);
    expect(csp).toMatch(/img-src [^;]*https:\/\/images\.unsplash\.com/);
    expect(csp).toMatch(/script-src 'self'/);
  });
});

describe('Cloudinary photo storage', () => {
  const photo = () =>
    sharp({ create: { width: 40, height: 30, channels: 3, background: '#0f766e' } })
      .jpeg()
      .toBuffer();

  it('uploads signed, re-encoded photos and deletes them by name', async () => {
    Object.assign(process.env, {
      STORAGE_DRIVER: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: '123',
      CLOUDINARY_API_SECRET: 'secret',
    });
    resetEnvCache();
    const calls = [];
    vi.stubGlobal('fetch', async (url, init) => {
      const form = init.body;
      calls.push({ url, form });
      const id = form.get('public_id');
      return new Response(
        JSON.stringify({
          secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/${id}.webp`,
        }),
        { status: 200 },
      );
    });

    const p = await saveListingPhoto(await photo());
    expect(p.url).toBe(
      `https://res.cloudinary.com/demo-cloud/image/upload/toletbd/listings/${p.storageKey}.webp`,
    );
    expect(p.thumbUrl).toContain(`toletbd/listings/${p.storageKey}_t.webp`);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    const form = calls[0].form;
    expect(form.get('api_key')).toBe('123');
    expect(form.get('signature')).toMatch(/^[a-f0-9]{40}$/);
    // The secret itself never leaves the server.
    expect([...form.values()].some((v) => v === 'secret')).toBe(false);
    const sent = Buffer.from(await form.get('file').arrayBuffer());
    expect((await sharp(sent).metadata()).format).toBe('webp');

    const avatar = await saveUserAvatar(await photo());
    expect(avatar.url).toContain(`toletbd/avatars/${avatar.storageKey}.webp`);

    calls.length = 0;
    await removeListingPhoto(p.storageKey);
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.cloudinary.com/v1_1/demo-cloud/image/destroy',
      'https://api.cloudinary.com/v1_1/demo-cloud/image/destroy',
    ]);
    expect(calls.map((c) => c.form.get('public_id')).sort()).toEqual([
      `toletbd/listings/${p.storageKey}`,
      `toletbd/listings/${p.storageKey}_t`,
    ]);
  });

  it('reports a failed upload instead of saving a broken photo', async () => {
    Object.assign(process.env, {
      STORAGE_DRIVER: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: '123',
      CLOUDINARY_API_SECRET: 'secret',
    });
    resetEnvCache();
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    await expect(saveListingPhoto(await photo())).rejects.toThrow(/Cloudinary upload failed/);
  });
});

describe('Brevo email (HTTPS, for hosts that block SMTP)', () => {
  it('is chosen by BREVO_API_KEY and sends the message as JSON', async () => {
    Object.assign(process.env, {
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_FROM: 'ToLetBD <team@example.com>',
    });
    delete process.env.MAIL_PROVIDER;
    resetEnvCache();
    expect(getEnv().MAIL_PROVIDER).toBe('brevo');
    const calls = [];
    vi.stubGlobal('fetch', async (url, init) => {
      calls.push({ url, init });
      return new Response('{"messageId":"1"}', { status: 201 });
    });
    await getMailProvider().send({
      to: 'a@example.com',
      subject: 'Hi',
      text: 'T',
      html: '<p>T</p>',
    });
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.headers['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(calls[0].init.body)).toEqual({
      sender: { name: 'ToLetBD', email: 'team@example.com' },
      to: [{ email: 'a@example.com' }],
      subject: 'Hi',
      textContent: 'T',
      htmlContent: '<p>T</p>',
    });

    vi.stubGlobal('fetch', async () => new Response('{"code":"unauthorized"}', { status: 401 }));
    await expect(
      getMailProvider().send({ to: 'a@example.com', subject: 'Hi', text: 'T', html: 'T' }),
    ).rejects.toThrow('Brevo rejected the email (HTTP 401, unauthorized)');
  });

  it('reads both sender forms', () => {
    expect(parseSender('team@example.com')).toEqual({ email: 'team@example.com' });
    expect(parseSender('"To Let" <x@y.com>')).toEqual({ name: 'To Let', email: 'x@y.com' });
  });
});
