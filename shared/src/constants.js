/** Roles a user account can hold. A Visitor is simply someone who is not signed in. */
export const ROLES = Object.freeze({
  USER: 'user',
  OWNER: 'owner',
  AGENT: 'agent',
  ADMIN: 'admin',
});

export const ROLE_VALUES = Object.freeze(Object.values(ROLES));

/** Roles a person may pick for themselves when registering. Agent and Admin are granted by an admin. */
export const SELF_SERVICE_ROLES = Object.freeze([ROLES.USER, ROLES.OWNER]);

export const USER_STATUS = Object.freeze({
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
});

export const OTP_PURPOSE = Object.freeze({
  VERIFY_PHONE: 'verify_phone',
  RESET_PASSWORD: 'reset_password',
  CHANGE_PHONE: 'change_phone',
});

/** One-time codes sent by email (and later by SMS) through the verification service. */
export const VERIFICATION_PURPOSE = Object.freeze({
  VERIFY_EMAIL: 'verify_email',
  RESET_PASSWORD: 'reset_password',
});

export const OTP_LENGTH = 6;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72; // bcrypt only uses the first 72 bytes

/** Stable error codes shared by API and client. */
export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_ADMIN: 'NOT_ADMIN',
  PHONE_IN_USE: 'PHONE_IN_USE',
  ROLE_LOCKED: 'ROLE_LOCKED',
  OTP_DAILY_LIMIT: 'OTP_DAILY_LIMIT',
  WRONG_ACCOUNT_TYPE: 'WRONG_ACCOUNT_TYPE',
  USE_ADMIN_SIGN_IN: 'USE_ADMIN_SIGN_IN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  PHONE_NOT_VERIFIED: 'PHONE_NOT_VERIFIED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EMAIL_TOKEN_INVALID: 'EMAIL_TOKEN_INVALID',
  SMS_UNAVAILABLE: 'SMS_UNAVAILABLE',
  SEEKER_ONLY: 'SEEKER_ONLY',
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_TOO_MANY_ATTEMPTS: 'OTP_TOO_MANY_ATTEMPTS',
  OTP_COOLDOWN: 'OTP_COOLDOWN',
  TWO_FACTOR_INVALID: 'TWO_FACTOR_INVALID',
  TOKEN_INVALID: 'TOKEN_INVALID',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});
