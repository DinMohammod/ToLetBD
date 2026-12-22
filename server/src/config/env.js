import path from 'node:path';
import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 characters');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  JWT_ACCESS_SECRET: secret,
  JWT_CHALLENGE_SECRET: secret,
  OTP_PEPPER: secret,
  FIELD_ENCRYPTION_KEY: z.string().regex(/^[a-f0-9]{64}$/i, 'must be 64 hex characters (32 bytes)'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  // SMS is postponed for the first release: "disabled" refuses to send, so no SMS settings are needed.
  // "console" prints codes for local development. A Bangladeshi gateway adapter is added later.
  SMS_PROVIDER: z.enum(['disabled', 'console']).default('disabled'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  // Left unset: "resend" when RESEND_API_KEY is set, "brevo" when BREVO_API_KEY is set, otherwise
  // "console" (refused in production). Brevo sends over HTTPS, so it works on hosts that block SMTP.
  MAIL_PROVIDER: z.enum(['console', 'smtp', 'resend', 'brevo']).optional(),
  RESEND_API_KEY: z.string().trim().optional(),
  BREVO_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
  MAIL_FROM: z.string().default('ToLetBD <no-reply@tolet.local>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  PAYMENT_PROVIDER: z.enum(['mock', 'sslcommerz']).default('mock'),
  // Mock gateway only: what an automatic plan renewal charge returns (dev/tests).
  MOCK_RECURRING_RESULT: z.enum(['success', 'failed']).default('failed'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWD: z.string().optional(),
  SSLCOMMERZ_SANDBOX: z.enum(['true', 'false']).default('true'),
  TOTP_ISSUER: z.string().default('ToLetBD'),
  // "production" (default) or "staging": a test copy of the site (demo, pilot, competition). Only
  // matters with NODE_ENV=production. Staging allows the mock payment page and local photo storage,
  // shows a "demo site" banner and keeps search engines out; every other protection stays on.
  APP_ENV: z.enum(['production', 'staging']).default('production'),
  // Where listing photos and avatars are kept: 'local' writes to UPLOAD_DIR (lost when a free host
  // restarts), 'cloudinary' uploads them to Cloudinary. Private documents always go to the database.
  STORAGE_DRIVER: z.enum(['local', 'cloudinary']).default('local'),
  CLOUDINARY_CLOUD_NAME: z.string().trim().optional(),
  CLOUDINARY_API_KEY: z.string().trim().optional(),
  CLOUDINARY_API_SECRET: z.string().trim().optional(),
  CLOUDINARY_FOLDER: z.string().trim().default('toletbd'),
  UPLOAD_DIR: z.string().default(path.resolve(import.meta.dirname, '../../uploads')),
  // Optional: the built web app (client/dist). When set, this server also sends the site, with
  // share-link previews for listing and category pages. Leave unset when the site is hosted elsewhere.
  CLIENT_DIST_DIR: z.string().trim().optional(),
  // Older private documents written to disk before they moved to the database (read-only fallback).
  PRIVATE_UPLOAD_DIR: z
    .string()
    .default(path.resolve(import.meta.dirname, '../../private-uploads')),
});

let cached;

/** Validates process.env once and returns a frozen config object. Fails fast on bad config. */
export function getEnv() {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const data = parsed.data;
  data.MAIL_PROVIDER ??= data.RESEND_API_KEY ? 'resend' : data.BREVO_API_KEY ? 'brevo' : 'console';
  // EMAIL_FROM is the documented name; MAIL_FROM is kept for existing setups.
  data.EMAIL_FROM ||= data.MAIL_FROM;
  if (data.NODE_ENV === 'production' && data.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console is not allowed in production');
  }
  if (data.NODE_ENV === 'production' && data.MAIL_PROVIDER === 'console') {
    throw new Error(
      'Email delivery is not configured: set RESEND_API_KEY (or BREVO_API_KEY) and EMAIL_FROM (MAIL_PROVIDER=console is not allowed in production)',
    );
  }
  if (data.MAIL_PROVIDER === 'brevo' && !data.BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is required when MAIL_PROVIDER=brevo');
  }
  if (data.MAIL_PROVIDER === 'resend' && !data.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is required when MAIL_PROVIDER=resend');
  }
  if (data.NODE_ENV === 'production' && /@[^>]*\.local>?$/.test(data.EMAIL_FROM)) {
    throw new Error('EMAIL_FROM must be an address on your verified sending domain in production');
  }
  if (parsed.data.MAIL_PROVIDER === 'smtp' && !parsed.data.SMTP_HOST) {
    throw new Error('SMTP_HOST is required when MAIL_PROVIDER=smtp');
  }
  const staging = data.APP_ENV === 'staging';
  if (
    parsed.data.NODE_ENV === 'production' &&
    parsed.data.PAYMENT_PROVIDER === 'mock' &&
    !staging
  ) {
    throw new Error(
      'PAYMENT_PROVIDER=mock is not allowed in production (set APP_ENV=staging for a test site)',
    );
  }
  if (
    parsed.data.PAYMENT_PROVIDER === 'sslcommerz' &&
    (!parsed.data.SSLCOMMERZ_STORE_ID || !parsed.data.SSLCOMMERZ_STORE_PASSWD)
  ) {
    throw new Error(
      'SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD are required when PAYMENT_PROVIDER=sslcommerz',
    );
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.STORAGE_DRIVER === 'local' && !staging) {
    throw new Error('STORAGE_DRIVER=local is not allowed in production; configure Cloudinary');
  }
  if (
    data.STORAGE_DRIVER === 'cloudinary' &&
    (!data.CLOUDINARY_CLOUD_NAME || !data.CLOUDINARY_API_KEY || !data.CLOUDINARY_API_SECRET)
  ) {
    throw new Error(
      'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required when STORAGE_DRIVER=cloudinary',
    );
  }
  cached = Object.freeze(parsed.data);
  return cached;
}

/** Test helper: forget the cached config so tests can change process.env. */
export function resetEnvCache() {
  cached = undefined;
}
