import { z } from 'zod';
import { ROLE_VALUES, USER_STATUS } from '../constants.js';
import { normalizeBdPhone } from '../phone.js';
import { nameSchema } from './auth.js';

export const updateProfileSchema = z.object({ name: nameSchema }).strict();

const bdMobileField = (label) =>
  z
    .string({ error: `Enter a valid ${label}` })
    .trim()
    .transform((v) => normalizeBdPhone(v))
    .refine((v) => Boolean(v), 'Enter a valid Bangladeshi mobile number (e.g., 017XXXXXXXX)');

export const ownerContactSchema = z
  .object({
    contactPhone: bdMobileField('Normal Phone Number'),
    whatsappPhone: bdMobileField('WhatsApp Number'),
  })
  .strict();

export const adminUpdateRolesSchema = z
  .object({
    roles: z
      .array(z.enum(ROLE_VALUES))
      .min(1)
      .transform((roles) => Array.from(new Set(roles))),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export const adminUpdateStatusSchema = z
  .object({
    status: z.enum(Object.values(USER_STATUS)),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminListUsersQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(80).optional(),
  role: z.enum(ROLE_VALUES).optional(),
  status: z.enum(Object.values(USER_STATUS)).optional(),
});

export const adminAuditQuerySchema = paginationSchema.extend({
  actorId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
  action: z.string().trim().max(60).optional(),
});

/** Step 1 of changing the sign-in mobile number: a code is sent to the NEW number. */
export const changePhoneSchema = z.object({ phone: bdMobileField('mobile number') }).strict();
/** Step 2: the code from that SMS confirms the number is yours. */
export const confirmPhoneSchema = z
  .object({
    phone: bdMobileField('mobile number'),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the 6-digit code'),
  })
  .strict();
