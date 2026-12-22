import { z } from 'zod';
import { PRICE_UNIT_KEYS, formFieldsSchema, localizedNameSchema } from './fields.js';

export const catalogKeySchema = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, 'Invalid key');

export const adminUpdateCategorySchema = z
  .object({
    name: localizedNameSchema.optional(),
    active: z.boolean().optional(),
    order: z.number().int().min(0).max(1000).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const adminUpdateSubcategorySchema = z
  .object({
    name: localizedNameSchema.optional(),
    active: z.boolean().optional(),
    order: z.number().int().min(0).max(1000).optional(),
    priceUnits: z
      .array(z.enum(PRICE_UNIT_KEYS))
      .min(1, 'Pick at least one way to charge rent')
      .refine((a) => new Set(a).size === a.length, 'Each unit once')
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Saving a form creates a new version. expectedVersion stops two admins overwriting each other. */
export const adminUpdateFormSchema = z
  .object({
    fields: formFieldsSchema,
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().min(3, 'Say briefly what changed').max(300),
  })
  .strict();
