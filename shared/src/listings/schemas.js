import { z } from 'zod';
import { normalizeBdPhone } from '../phone.js';
import { PRICE_UNIT_KEYS, localizedNameSchema } from '../catalog/fields.js';
import { catalogKeySchema } from '../catalog/adminSchemas.js';
import { CONTACT_IN_TEXT_MESSAGE, findContactInfo } from './contactInfo.js';

export const LISTING_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  PUBLISHED: 'published',
  REJECTED: 'rejected',
  ARCHIVED: 'archived',
});
export const LISTING_STATUS_VALUES = Object.freeze(Object.values(LISTING_STATUS));

export const LISTING_STATUS_LABELS = Object.freeze({
  draft: { en: 'Draft', bn: 'খসড়া' },
  pending: { en: 'Waiting for review', bn: 'যাচাই চলছে' },
  published: { en: 'Live', bn: 'চালু' },
  rejected: { en: 'Needs changes', bn: 'সংশোধন দরকার' },
  archived: { en: 'Hidden', bn: 'বন্ধ' },
});

export const AVAILABILITY = Object.freeze({
  AVAILABLE: 'available',
  UNDER_DISCUSSION: 'under_discussion',
  RENTED: 'rented',
});
export const AVAILABILITY_VALUES = Object.freeze(Object.values(AVAILABILITY));
export const AVAILABILITY_LABELS = Object.freeze({
  available: { en: 'Available', bn: 'খালি আছে' },
  under_discussion: { en: 'Under discussion', bn: 'আলোচনা চলছে' },
  rented: { en: 'Rented', bn: 'ভাড়া হয়ে গেছে' },
});

/** max is the absolute ceiling; each owner plan sets its own lower limit (maxImagesPerListing). */
export const PHOTO_LIMITS = Object.freeze({ min: 1, max: 30, maxBytes: 8 * 1024 * 1024 });

/** Rough box around Bangladesh. A pin outside it is a mistake. */
export const BD_BOUNDS = Object.freeze({ minLat: 20.5, maxLat: 26.7, minLng: 88.0, maxLng: 92.7 });

/** Dotted location key: division, division.district, ...district.upazila, ...upazila.area */
export const locationKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{1,39}(\.[a-z][a-z0-9_]{1,39}){0,3}$/, 'Invalid location');

export const locationDepth = (key) => key.split('.').length;
export const LOCATION_TYPES = Object.freeze(['division', 'district', 'upazila', 'area']);
export const locationType = (key) => LOCATION_TYPES[locationDepth(key) - 1];

const noContact = (schema) =>
  schema.superRefine((text, ctx) => {
    const kind = findContactInfo(text);
    if (kind) ctx.addIssue({ code: 'custom', message: CONTACT_IN_TEXT_MESSAGE[kind] });
  });

const title = noContact(
  z
    .string()
    .trim()
    .min(10, 'Write at least 10 characters')
    .max(100, 'Keep it under 100 characters'),
);
const description = noContact(
  z
    .string()
    .trim()
    .min(30, 'Write at least 30 characters')
    .max(3000, 'Keep it under 3000 characters'),
);
const rent = z
  .object({
    amount: z
      .number({ error: 'Enter the rent' })
      .int('Enter a whole number of taka')
      .min(1, 'Enter the rent')
      .max(100_000_000, 'That is too high'),
    unit: z.enum(PRICE_UNIT_KEYS, { error: 'Pick how rent is charged' }),
  })
  .strict();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Enter a valid date');

const listingFields = {
  title,
  description,
  rent,
  availableFrom: isoDate,
  locationKey: locationKeySchema,
  // Checked against the subcategory form version on the server.
  details: z.record(z.string(), z.unknown()),
  // Direct owner or agent/caretaker. Optional so listings made before it existed stay valid.
  postedBy: z.enum(['owner', 'agent'], { error: 'Pick who is posting' }).optional(),
};

/** Saving a draft: everything optional, but whatever is sent must be valid. */
export const listingDraftSchema = z
  .object(Object.fromEntries(Object.entries(listingFields).map(([k, s]) => [k, s.optional()])))
  .strict();

export const listingCreateSchema = listingDraftSchema.extend({ subcategoryKey: catalogKeySchema });

/** What a listing needs before it can go to review. */
export const listingCompleteSchema = z.object(listingFields);

const bdPhone = z.string().transform((v, ctx) => {
  const p = normalizeBdPhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid Bangladesh mobile number' });
    return z.NEVER;
  }
  return p;
});

/** Locked information: shown only after a renter pays to unlock (and to the owner and admins). */
export const listingPrivateSchema = z
  .object({
    phones: z
      .array(z.object({ number: bdPhone, whatsapp: z.boolean().default(false) }).strict())
      .length(2, 'Give two contact numbers')
      .superRefine((phones, ctx) => {
        if (phones.length === 2 && phones[0].number === phones[1].number) {
          ctx.addIssue({
            code: 'custom',
            path: [1, 'number'],
            message: 'Use two different numbers',
          });
        }
        if (!phones.some((p) => p.whatsapp)) {
          ctx.addIssue({ code: 'custom', message: 'Mark at least one number as WhatsApp' });
        }
      }),
    address: z
      .string()
      .trim()
      .min(10, 'Write the full address: house, road, area')
      .max(300, 'Keep it under 300 characters'),
    geo: z
      .object({
        lat: z.number().min(BD_BOUNDS.minLat).max(BD_BOUNDS.maxLat),
        lng: z.number().min(BD_BOUNDS.minLng).max(BD_BOUNDS.maxLng),
      })
      .strict({ error: 'Put the pin on the map' }),
  })
  .strict();

export const availabilitySchema = z.object({ availability: z.enum(AVAILABILITY_VALUES) }).strict();

export const photoOrderSchema = z
  .object({ ids: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(PHOTO_LIMITS.max) })
  .strict();

export const adminApproveSchema = z.object({ revision: z.number().int().min(1) }).strict();
export const adminRejectSchema = z
  .object({
    revision: z.number().int().min(1),
    reason: z.string().trim().min(5, 'Tell the owner what to fix').max(500),
  })
  .strict();

export const adminListingsQuerySchema = z.object({
  status: z.enum(LISTING_STATUS_VALUES).optional(),
  // Show one owner's listings only.
  ownerId: z
    .string()
    .regex(/^[a-f0-9]{24}$/, 'Invalid owner')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const LISTING_SORT = Object.freeze({
  NEWEST: 'newest',
  RENT_ASC: 'rent_asc',
  RENT_DESC: 'rent_desc',
});
export const LISTING_SORT_VALUES = Object.freeze(Object.values(LISTING_SORT));

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);

export const publicListingsQuerySchema = z
  .object({
    q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    subcategory: z.preprocess(emptyToUndefined, catalogKeySchema.optional()),
    category: z.preprocess(emptyToUndefined, catalogKeySchema.optional()),
    location: z.preprocess(emptyToUndefined, locationKeySchema.optional()),
    availability: z.preprocess(emptyToUndefined, z.enum(AVAILABILITY_VALUES).optional()),
    rentUnit: z.preprocess(emptyToUndefined, z.enum(PRICE_UNIT_KEYS).optional()),
    minRent: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(100_000_000).optional(),
    ),
    maxRent: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(100_000_000).optional(),
    ),
    bedrooms: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(20).optional()),
    furnishing: z.preprocess(
      emptyToUndefined,
      z.enum(['unfurnished', 'semi_furnished', 'furnished']).optional(),
    ),
    tenantType: z.preprocess(
      emptyToUndefined,
      z.enum(['family', 'small_family', 'bachelor_male', 'bachelor_female', 'any']).optional(),
    ),
    gender: z.preprocess(emptyToUndefined, z.enum(['male', 'female']).optional()),
    sort: z.preprocess(emptyToUndefined, z.enum(LISTING_SORT_VALUES).default(LISTING_SORT.NEWEST)),
    page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(500).default(1)),
    limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(20)),
  })
  .superRefine((v, ctx) => {
    if (v.minRent !== undefined && v.maxRent !== undefined && v.minRent > v.maxRent) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxRent'],
        message: 'Maximum rent must be at least the minimum rent',
      });
    }
  });

export const adminCreateLocationSchema = z
  .object({ parentKey: locationKeySchema, name: localizedNameSchema })
  .strict()
  .refine((v) => [2, 3].includes(locationDepth(v.parentKey)), {
    message: 'Upazilas go under a district, areas under an upazila',
    path: ['parentKey'],
  });

export const adminUpdateLocationSchema = z
  .object({ name: localizedNameSchema.optional(), active: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
