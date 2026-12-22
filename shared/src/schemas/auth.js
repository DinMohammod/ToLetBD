import { z } from 'zod';
import {
  OTP_LENGTH,
  OTP_PURPOSE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SELF_SERVICE_ROLES,
} from '../constants.js';
import { normalizeBdPhone } from '../phone.js';

export const phoneSchema = z
  .string({ error: 'Phone number is required' })
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeBdPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid Bangladesh mobile number, e.g. 017XXXXXXXX',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const emailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .email('Please enter a valid email address.');

/** Detects whether an input is an email address or a Bangladesh mobile number, returning a normalized value. */
export function parseIdentifier(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const parsed = emailSchema.safeParse(trimmed);
    return parsed.success ? { type: 'email', value: parsed.data } : null;
  }
  const normalized = normalizeBdPhone(trimmed);
  return normalized ? { type: 'phone', value: normalized } : null;
}

export const identifierSchema = z
  .string({ error: 'Email or mobile number is required' })
  .trim()
  .min(1, 'Email or mobile number is required')
  .transform((value, ctx) => {
    const parsed = parseIdentifier(value);
    if (!parsed) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid email address or Bangladesh mobile number',
      });
      return z.NEVER;
    }
    return parsed.value;
  });

export const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value) return undefined;
    const normalized = normalizeBdPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid Bangladesh mobile number, e.g. 017XXXXXXXX',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const optionalEmailSchema = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value) return undefined;
    const parsed = emailSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({ code: 'custom', message: 'Please enter a valid email address.' });
      return z.NEVER;
    }
    return parsed.data;
  });

export const passwordSchema = z
  .string({ error: 'Password is required' })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Password must contain a letter and a number');

export const nameSchema = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(80, 'Name must be at most 80 characters');

export const otpCodeSchema = z
  .string({ error: 'Code is required' })
  .trim()
  .regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), `Enter the ${OTP_LENGTH}-digit code`);

export const totpCodeSchema = z
  .string({ error: 'Code is required' })
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app');

export const registerSchema = z
  .object({
    name: nameSchema,
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    password: passwordSchema,
    accountType: z.enum(SELF_SERVICE_ROLES).default('user'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      const message = 'Provide an email address or a mobile number';
      ctx.addIssue({ code: 'custom', path: ['email'], message });
      ctx.addIssue({ code: 'custom', path: ['phone'], message });
    }
  });

export const loginFormSchema = z
  .object({
    identifier: identifierSchema,
    password: z.string().min(1, 'Password is required').max(PASSWORD_MAX_LENGTH),
  })
  .strict();

export const loginSchema = z
  .object({
    identifier: identifierSchema.optional(),
    phone: phoneSchema.optional(),
    email: emailSchema.optional(),
    password: z.string().min(1, 'Password is required').max(PASSWORD_MAX_LENGTH),
    // Sent by the Admin Sign In page: the server refuses accounts without the admin role.
    adminOnly: z.boolean().optional(),
    // Sent by the User / Owner tabs: the server refuses an account of the other kind.
    expectedRole: z.enum(['user', 'owner']).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.identifier && !data.phone && !data.email) {
      ctx.addIssue({
        code: 'custom',
        path: ['identifier'],
        message: 'Email or mobile number is required',
      });
    }
  });

export const requestOtpSchema = z
  .object({
    phone: phoneSchema,
    purpose: z.enum([OTP_PURPOSE.VERIFY_PHONE, OTP_PURPOSE.RESET_PASSWORD]),
  })
  .strict();

export const verifyPhoneSchema = z.object({ phone: phoneSchema, code: otpCodeSchema }).strict();

export const verifyEmailSchema = z
  .object({ token: z.string().trim().min(20, 'Invalid verification link').max(256) })
  .strict();

export const resendEmailSchema = z.object({ email: emailSchema }).strict();

export const resetPasswordSchema = z
  .object({ phone: phoneSchema, code: otpCodeSchema, newPassword: passwordSchema })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(PASSWORD_MAX_LENGTH),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: 'New password must be different',
    path: ['newPassword'],
  });

export const twoFactorChallengeSchema = z
  .object({ challengeToken: z.string().min(10), code: totpCodeSchema })
  .strict();

export const twoFactorSetupSchema = z.object({ challengeToken: z.string().min(10) }).strict();
