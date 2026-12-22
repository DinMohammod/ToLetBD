import { maskPhone } from '@pp/shared';
import { getEnv } from '../../config/env.js';

/**
 * SMS providers share one interface: send(phone, message) -> Promise<void>.
 * A Bangladeshi SMS gateway provider is added before launch; "console" is for development only.
 */

/** In tests, messages are kept here instead of being printed. */
export const testOutbox = [];

const consoleProvider = {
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
    default:
      return consoleProvider;
  }
}
