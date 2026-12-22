import { z } from 'zod';

const REQUIRED = 'This field is required';

/** Form inputs send '' for an empty box; treat that (and null) as "not filled". */
const blank = (v) => v === '' || v === null || v === undefined;

function numberSchema(f) {
  let s = z.number({ error: (iss) => (iss.input === undefined ? REQUIRED : 'Enter a number') });
  if (f.integer) s = s.int('Enter a whole number');
  if (f.min !== undefined) s = s.min(f.min, `Must be at least ${f.min}`);
  if (f.max !== undefined) s = s.max(f.max, `Must be at most ${f.max}`);
  return s;
}

function baseSchema(f) {
  const values = (f.options || []).map((o) => o.value);
  switch (f.type) {
    case 'text':
    case 'textarea': {
      const max = f.maxLength ?? (f.type === 'text' ? 200 : 2000);
      let s = z.string({ error: REQUIRED }).trim().max(max, `At most ${max} characters`);
      if (f.required) s = s.min(1, REQUIRED);
      return s;
    }
    case 'number':
      return numberSchema(f);
    case 'select':
      return z.enum(values, {
        error: (iss) => (iss.input === undefined ? REQUIRED : 'Pick one of the options'),
      });
    case 'multiselect': {
      let s = z.array(z.enum(values, { error: 'Pick from the options' }));
      if (f.required) s = s.min(1, 'Pick at least one');
      return s;
    }
    case 'boolean':
      return z.boolean();
    case 'date':
      return z.string({ error: REQUIRED }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date');
    default:
      throw new Error(`Unknown field type: ${f.type}`);
  }
}

function normalize(f) {
  return (v) => {
    if (f.type === 'multiselect')
      return Array.isArray(v) ? (v.length ? v : undefined) : blank(v) ? undefined : v;
    if (f.type === 'boolean') {
      if (v === 'true') return true;
      if (v === 'false') return false;
      return blank(v) ? undefined : v;
    }
    if (blank(v)) return undefined;
    if (f.type === 'number' && typeof v === 'string') return Number(v.trim());
    if ((f.type === 'text' || f.type === 'textarea') && typeof v === 'string' && v.trim() === '')
      return undefined;
    return v;
  };
}

/**
 * Builds the validator for a listing's subcategory-specific details from its form fields. The browser and
 * the server use this same function, so they can never disagree. Unknown keys are rejected.
 */
export function buildDetailsSchema(fields) {
  const shape = {};
  for (const f of fields) {
    const base = baseSchema(f);
    shape[f.key] = z.preprocess(normalize(f), f.required ? base : base.optional());
  }
  return z.object(shape).strict();
}

/** Drops empty values so stored details only hold what the owner filled in. */
export function compactDetails(details) {
  return Object.fromEntries(
    Object.entries(details).filter(
      ([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0),
    ),
  );
}
