import { z } from 'zod';

/** Input types a listing form field can use. File uploads are not a form field: photos come in M3. */
export const FIELD_TYPES = Object.freeze([
  'text',
  'textarea',
  'number',
  'select',
  'multiselect',
  'boolean',
  'date',
]);

/** Groups fields on the form. Order here is the order on screen. */
export const FIELD_SECTIONS = Object.freeze({
  details: { en: 'Details', bn: 'বিস্তারিত' },
  facilities: { en: 'Facilities', bn: 'সুবিধা' },
  rules: { en: 'Rules and terms', bn: 'নিয়ম ও শর্ত' },
});
export const FIELD_SECTION_KEYS = Object.freeze(Object.keys(FIELD_SECTIONS));

/** How rent is charged. Each subcategory allows some of these. */
export const PRICE_UNITS = Object.freeze({
  month: { en: 'per month', bn: 'প্রতি মাস' },
  week: { en: 'per week', bn: 'প্রতি সপ্তাহ' },
  day: { en: 'per day', bn: 'প্রতি দিন' },
  shift: { en: 'per shift', bn: 'প্রতি শিফট' },
});
export const PRICE_UNIT_KEYS = Object.freeze(Object.keys(PRICE_UNITS));

/**
 * Restricted information (exact address, map location, owner contact, identity documents) is stored by the
 * platform in a protected place and unlocked only after payment. It must never become an ordinary form field,
 * or it would be shown publicly. These checks block such fields in the catalog, including admin edits.
 */
const RESTRICTED_KEY_WORDS = new Set([
  'address',
  'addr',
  'phone',
  'mobile',
  'contact',
  'email',
  'whatsapp',
  'imo',
  'telegram',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'coordinate',
  'coordinates',
  'gps',
  'map',
  'maps',
  'nid',
  'passport',
  'holding',
]);
const RESTRICTED_KEY_PHRASES = ['house_no', 'road_no', 'flat_no', 'plus_code', 'location_exact'];

/** True if a field key would hold restricted information. Matches whole words, so flat_size is fine. */
export function isRestrictedKey(key) {
  const k = key.toLowerCase();
  return (
    k.split('_').some((w) => RESTRICTED_KEY_WORDS.has(w)) ||
    RESTRICTED_KEY_PHRASES.some((p) => k.includes(p))
  );
}
export const RESTRICTED_LABEL_PATTERN =
  /(\baddress\b|\bphone\b|\bmobile\b|\bcontact\b|e-?mail|whats ?app|\bnid\b|national id|passport|latitude|longitude|\bgps\b|google map|holding|house no|road no|ফোন|মোবাইল|ঠিকানা|যোগাযোগ|এনআইডি|জাতীয় পরিচয়|হোল্ডিং)/i;

const RESTRICTED_MESSAGE =
  'This would hold restricted information (address, location, contact or identity). The platform keeps that locked; it cannot be a form field.';

const keyPattern = /^[a-z][a-z0-9_]{1,39}$/;
const optionValuePattern = /^[a-z0-9][a-z0-9_]{0,39}$/;

const localizedLabel = z
  .object({
    en: z.string().trim().min(1, 'English label is required').max(80),
    bn: z.string().trim().max(80).default(''),
  })
  .strict()
  .superRefine((label, ctx) => {
    if (RESTRICTED_LABEL_PATTERN.test(label.en) || RESTRICTED_LABEL_PATTERN.test(label.bn)) {
      ctx.addIssue({ code: 'custom', message: RESTRICTED_MESSAGE });
    }
  });

export const fieldOptionSchema = z
  .object({
    value: z.string().regex(optionValuePattern, 'Use lowercase letters, numbers and _'),
    label: localizedLabel,
  })
  .strict();

/** One field of a subcategory's listing form. Used for the built-in forms and for every admin edit. */
export const fieldDefinitionSchema = z
  .object({
    key: z
      .string()
      .regex(keyPattern, 'Key: start with a letter; lowercase letters, numbers and _ only')
      .refine((k) => !isRestrictedKey(k), RESTRICTED_MESSAGE),
    label: localizedLabel,
    type: z.enum(FIELD_TYPES),
    section: z.enum(FIELD_SECTION_KEYS).default('details'),
    required: z.boolean().default(false),
    help: z.string().trim().max(200).optional(),
    unit: z.string().trim().max(20).optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    integer: z.boolean().optional(),
    maxLength: z.number().int().min(1).max(2000).optional(),
    options: z.array(fieldOptionSchema).max(60).optional(),
    /** Built-in fields the platform relies on: admins can relabel them but not remove them or change type. */
    locked: z.boolean().default(false),
  })
  .strict()
  .superRefine((f, ctx) => {
    const hasOptions = f.type === 'select' || f.type === 'multiselect';
    if (hasOptions && (!f.options || f.options.length < 2)) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Add at least 2 options' });
    }
    if (!hasOptions && f.options?.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Only choice fields have options',
      });
    }
    if (f.options) {
      const values = f.options.map((o) => o.value);
      if (new Set(values).size !== values.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['options'],
          message: 'Option values must be unique',
        });
      }
    }
    if (f.type !== 'number' && (f.min !== undefined || f.max !== undefined || f.integer)) {
      ctx.addIssue({ code: 'custom', path: ['min'], message: 'Only number fields have limits' });
    }
    if (f.min !== undefined && f.max !== undefined && f.min > f.max) {
      ctx.addIssue({
        code: 'custom',
        path: ['max'],
        message: 'Maximum must be at least the minimum',
      });
    }
    if (f.maxLength !== undefined && f.type !== 'text' && f.type !== 'textarea') {
      ctx.addIssue({
        code: 'custom',
        path: ['maxLength'],
        message: 'Only text fields have a length',
      });
    }
    if (f.type === 'boolean' && f.required) {
      ctx.addIssue({
        code: 'custom',
        path: ['required'],
        message: 'A yes/no field cannot be required',
      });
    }
  });

export const formFieldsSchema = z
  .array(fieldDefinitionSchema)
  .min(1, 'A form needs at least one field')
  .max(60, 'A form can have at most 60 fields')
  .superRefine((fields, ctx) => {
    const seen = new Set();
    fields.forEach((f, i) => {
      if (seen.has(f.key)) {
        ctx.addIssue({ code: 'custom', path: [i, 'key'], message: `Key "${f.key}" is used twice` });
      }
      seen.add(f.key);
    });
  });

export const localizedNameSchema = localizedLabel;
