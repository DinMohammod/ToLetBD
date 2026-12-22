import { ERROR_CODES, maskPhone } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';

/**
 * SMS providers share one interface: send(phone, message) -> Promise<void>.
 * SMS is postponed for the first release, so the default provider is "disabled". To add a
 * Bangladeshi gateway (e.g. SSL Wireless or BulkSMSBD) later: write an adapter with the same
 * send() signature, add its name to SMS_PROVIDER in config/env.js, and return it below.
 */

/** In tests, messages are kept here instead of being printed. */
export const testOutbox = [];

export const smsUnavailable = () =>
  new AppError(
    503,
    ERROR_CODES.SMS_UNAVAILABLE,
    'Phone verification by SMS is not available yet. Please use your email address.',
  );

const disabledProvider = {
  enabled: false,
  async send() {
    throw smsUnavailable();
  },
};

const consoleProvider = {
  enabled: true,
  async send(phone, message) {
    if (getEnv().NODE_ENV === 'test') {
      testOutbox.push({ phone, message, at: new Date() });
      return;
    }
    // Development only: printed outside the structured logger on purpose so log redaction stays strict.
    console.info(`[dev SMS] to ${maskPhone(phone)}: ${message}`);
  },
};

export function getSmsProvider() {
  switch (getEnv().SMS_PROVIDER) {
    case 'console':
      return consoleProvider;
    case 'disabled':
    default:
      return disabledProvider;
  }
}

/** True when an SMS provider is configured. Phone-code routes check this before doing anything. */
export const smsEnabled = () => getSmsProvider().enabled;
