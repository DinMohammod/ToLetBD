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
  SMS_PROVIDER: z.enum(['console']).default('console'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  MAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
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
  // Where listing photos are kept. 'local' writes to UPLOAD_DIR (development only until Cloudinary is set up).
  STORAGE_DRIVER: z.enum(['local']).default('local'),
  UPLOAD_DIR: z.string().default(path.resolve(import.meta.dirname, '../../uploads')),
  // NID, selfie, ownership proof and nameplate photos: encrypted, NEVER served as static files.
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
  if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console is not allowed in production');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.MAIL_PROVIDER === 'console') {
    throw new Error('MAIL_PROVIDER=console is not allowed in production');
  }
  if (parsed.data.MAIL_PROVIDER === 'smtp' && !parsed.data.SMTP_HOST) {
    throw new Error('SMTP_HOST is required when MAIL_PROVIDER=smtp');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_PROVIDER === 'mock') {
    throw new Error('PAYMENT_PROVIDER=mock is not allowed in production');
  }
  if (
    parsed.data.PAYMENT_PROVIDER === 'sslcommerz' &&
    (!parsed.data.SSLCOMMERZ_STORE_ID || !parsed.data.SSLCOMMERZ_STORE_PASSWD)
  ) {
    throw new Error(
      'SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD are required when PAYMENT_PROVIDER=sslcommerz',
    );
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.STORAGE_DRIVER === 'local') {
    throw new Error('STORAGE_DRIVER=local is not allowed in production; configure Cloudinary');
  }
  cached = Object.freeze(parsed.data);
  return cached;
}

/** Test helper: forget the cached config so tests can change process.env. */
export function resetEnvCache() {
  cached = undefined;
}
