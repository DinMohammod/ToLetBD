import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
// Same as the real server (config/db.js): strip $-operators from client-supplied filters.
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { testOutbox } from '../src/providers/sms/index.js';
import { setTestMailFailure, testMailOutbox } from '../src/providers/mail/index.js';

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdefghijkl',
  JWT_CHALLENGE_SECRET: 'test-challenge-secret-0123456789abcdefghij',
  OTP_PEPPER: 'test-otp-pepper-0123456789abcdefghijklmnopq',
  FIELD_ENCRYPTION_KEY: 'a'.repeat(64),
  BCRYPT_ROUNDS: '4',
  // Most tests run with the development SMS provider so the (postponed) phone flows stay covered;
  // tests of the SMS-off behaviour switch it to "disabled" themselves.
  SMS_PROVIDER: 'console',
  CLIENT_ORIGINS: 'http://localhost:5173',
  UPLOAD_DIR: path.join(os.tmpdir(), `pp-test-uploads-${process.pid}`),
  PRIVATE_UPLOAD_DIR: path.join(os.tmpdir(), `pp-test-private-${process.pid}`),
});

beforeAll(async () => {
  const uri = inject('mongoUri');
  process.env.MONGODB_URI = uri;
  const dbName = `test_${Math.random().toString(36).slice(2, 10)}`;
  await mongoose.connect(uri, { dbName });
  await mongoose.connection.syncIndexes();
});

afterEach(async () => {
  testOutbox.length = 0;
  testMailOutbox.length = 0;
  setTestMailFailure(null);
  const collections = await mongoose.connection.db.collections();
  // Audit log blocks deleteMany through Mongoose on purpose; clear it with the raw driver in tests only.
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
