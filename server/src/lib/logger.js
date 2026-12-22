import pino from 'pino';

const isTest = process.env.NODE_ENV === 'test';

/**
 * Personal data and secrets are redacted from logs (master prompt: never expose confidential data in logs).
 */
export const logger = pino({
  level: isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.newPassword',
      '*.currentPassword',
      '*.code',
      '*.token',
      '*.refreshToken',
      '*.challengeToken',
      '*.phone',
    ],
    censor: '[redacted]',
  },
});
