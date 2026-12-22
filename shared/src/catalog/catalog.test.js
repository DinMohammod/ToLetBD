import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATALOG,
  buildDetailsSchema,
  compactDetails,
  fieldDefinitionSchema,
  formFieldsSchema,
  isRestrictedKey,
} from './index.js';

const allSubcategories = DEFAULT_CATALOG.flatMap((c) => c.subcategories);

describe('built-in catalog', () => {
  it('has the 4 categories and 16 subcategories from the master prompt', () => {
    expect(DEFAULT_CATALOG.map((c) => c.key)).toEqual([
      'residential',
      'commercial',
      'event',
      'billboard',
    ]);
    expect(allSubcategories.map((s) => s.key)).toEqual([
      'family_house',
      'apartment',
      'bachelor',
      'mess_hostel',
      'duplex',
      'shared',
      'shop',
      'showroom',
      'office',
      'restaurant_space',
      'warehouse',
      'cold_storage',
      'community_center',
      'auditorium',
      'digital_billboard',
      'manual_billboard',
    ]);
  });

  it.each(allSubcategories.map((s) => [s.key, s]))(
    '%s form passes the field rules',
    (_key, sub) => {
      const result = formFieldsSchema.safeParse(sub.fields);
      expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
      expect(sub.name.bn).not.toBe('');
      expect(sub.priceUnits.length).toBeGreaterThan(0);
    },
  );

  it('has a Bangla label for every field and option', () => {
    for (const sub of allSubcategories) {
      for (const f of sub.fields) {
        expect(f.label.bn, `${sub.key}.${f.key}`).toBeTruthy();
        for (const o of f.options || [])
          expect(o.label.bn, `${sub.key}.${f.key}.${o.value}`).toBeTruthy();
      }
    }
  });

  it('never contains a field for restricted information', () => {
    for (const sub of allSubcategories) {
      for (const f of sub.fields) expect(isRestrictedKey(f.key), `${sub.key}.${f.key}`).toBe(false);
    }
  });
});

describe('field rules', () => {
  const base = { label: { en: 'Something', bn: 'কিছু' }, type: 'text' };

  it.each([
    'exact_address',
    'owner_phone',
    'mobile',
    'lat',
    'map_url',
    'gps_point',
    'nid_number',
    'house_no',
  ])('blocks restricted key %s', (key) => {
    expect(fieldDefinitionSchema.safeParse({ ...base, key }).success).toBe(false);
  });

  it('allows keys that only contain a restricted word inside another word', () => {
    expect(isRestrictedKey('flat_size')).toBe(false);
    expect(isRestrictedKey('platform_height')).toBe(false);
    expect(isRestrictedKey('max_guests')).toBe(false);
  });

  it.each([
    { en: 'Owner phone' },
    { en: 'Full address' },
    { en: 'Landmark', bn: 'বাসার ঠিকানা' },
    { en: 'Contact person' },
  ])('blocks restricted label %o', (label) => {
    const r = fieldDefinitionSchema.safeParse({
      ...base,
      key: 'landmark',
      label: { bn: '', ...label },
    });
    expect(r.success).toBe(false);
  });

  it('requires at least two options for choice fields', () => {
    const r = fieldDefinitionSchema.safeParse({
      ...base,
      key: 'kind',
      type: 'select',
      options: [{ value: 'a', label: { en: 'A' } }],
    });
    expect(r.success).toBe(false);
  });

  it('rejects duplicate keys and unknown properties', () => {
    const f = { ...base, key: 'dup' };
    expect(formFieldsSchema.safeParse([f, f]).success).toBe(false);
    expect(fieldDefinitionSchema.safeParse({ ...f, script: 'x' }).success).toBe(false);
  });
});

describe('details validation built from a form', () => {
  const apartment = allSubcategories.find((s) => s.key === 'apartment');
  const schema = buildDetailsSchema(formFieldsSchema.parse(apartment.fields));

  it('accepts form input with numbers typed as text and drops empty boxes', () => {
    const r = schema.safeParse({
      bedrooms: '3',
      bathrooms: '2',
      size_sqft: '1200',
      furnishing: 'semi_furnished',
      tenant_type: 'family',
      balconies: '',
      facilities: ['lift', 'generator'],
      house_rules: '   ',
    });
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    expect(compactDetails(r.data)).toEqual({
      bedrooms: 3,
      bathrooms: 2,
      size_sqft: 1200,
      furnishing: 'semi_furnished',
      tenant_type: 'family',
      facilities: ['lift', 'generator'],
    });
  });

  it('reports missing required fields, bad numbers and unknown options', () => {
    const r = schema.safeParse({ bedrooms: '2.5', bathrooms: 'abc', furnishing: 'castle' });
    expect(r.success).toBe(false);
    const byPath = Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
    expect(byPath.bedrooms).toBe('Enter a whole number');
    expect(byPath.bathrooms).toBe('Enter a number');
    expect(byPath.furnishing).toBe('Pick one of the options');
    expect(byPath.size_sqft).toBe('This field is required');
    expect(byPath.tenant_type).toBe('This field is required');
  });

  it('rejects fields that are not on the form, such as an address', () => {
    const r = schema.safeParse({
      bedrooms: 3,
      bathrooms: 2,
      size_sqft: 1000,
      furnishing: 'furnished',
      tenant_type: 'any',
      exact_address: 'Road 5, House 10',
    });
    expect(r.success).toBe(false);
  });

  it('applies number limits', () => {
    const r = schema.safeParse({
      bedrooms: 50,
      bathrooms: 1,
      size_sqft: 1000,
      furnishing: 'furnished',
      tenant_type: 'any',
    });
    expect(r.error.issues[0].message).toBe('Must be at most 20');
  });
});
