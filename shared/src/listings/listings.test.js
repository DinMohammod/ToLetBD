import { describe, expect, it } from 'vitest';
import {
  adminCreateLocationSchema,
  findContactInfo,
  listingCompleteSchema,
  listingDraftSchema,
  listingPrivateSchema,
  locationType,
  publicListingsQuerySchema,
} from './index.js';

describe('findContactInfo', () => {
  it.each([
    ['Call 01712345678 now', 'phone'],
    ['ফোন ০১৭১২৩৪৫৬৭৮', 'phone'],
    ['017-1234 5678', 'phone'],
    ['+88 017 1234 5678', 'phone'],
    ['(017) 12-34-56-78', 'phone'],
    ['number 1712345678', 'phone'],
    ['mail me at rahim@example.com', 'email'],
    ['see www.example.com', 'link'],
    ['facebook.com/myflat', 'link'],
  ])('finds %s', (text, kind) => expect(findContactInfo(text)).toBe(kind));

  it.each([
    'Rent 15000, advance 30000, service charge 2000',
    '10000 13000 15000 per room',
    'Flat size 1200 sqft on the 5th floor, 3 bedrooms',
    'Near Kandirpar, 2 minutes from the main road',
    'ভাড়া ১৫০০০ টাকা',
  ])('allows %s', (text) => expect(findContactInfo(text)).toBeNull());
});

describe('listing schemas', () => {
  const complete = {
    title: 'Two bedroom flat near Kandirpar',
    description: 'Bright flat on the third floor with lift, generator and gas line. Family only.',
    rent: { amount: 15000, unit: 'month' },
    availableFrom: '2027-01-01',
    locationKey: 'chattogram.cumilla.adarsha_sadar',
    details: { bedrooms: 2 },
  };

  it('accepts a complete listing and a partial draft', () => {
    expect(listingCompleteSchema.safeParse(complete).success).toBe(true);
    expect(listingDraftSchema.safeParse({ title: complete.title }).success).toBe(true);
    expect(listingCompleteSchema.safeParse({ title: complete.title }).success).toBe(false);
  });

  it('rejects contact details in the title or description', () => {
    const r = listingDraftSchema.safeParse({ description: `${complete.description} 01712345678` });
    expect(r.success).toBe(false);
    expect(r.error.issues[0].message).toMatch(/phone number/);
  });

  it('rejects unknown keys and bad rent', () => {
    expect(listingDraftSchema.safeParse({ phone: '01712345678' }).success).toBe(false);
    expect(listingDraftSchema.safeParse({ rent: { amount: 1.5, unit: 'month' } }).success).toBe(
      false,
    );
    expect(listingDraftSchema.safeParse({ rent: { amount: 100, unit: 'year' } }).success).toBe(
      false,
    );
  });
});

describe('listingPrivateSchema', () => {
  const ok = {
    phones: [
      { number: '01712345678', whatsapp: true },
      { number: '+8801812345678', whatsapp: false },
    ],
    address: 'House 12, Road 3, Kandirpar, Cumilla',
    geo: { lat: 23.4607, lng: 91.1809 },
  };

  it('accepts two numbers with a WhatsApp and normalizes them', () => {
    const r = listingPrivateSchema.parse(ok);
    expect(r.phones[1].number).toBe('01812345678');
  });

  it('needs exactly two different numbers and one WhatsApp', () => {
    expect(listingPrivateSchema.safeParse({ ...ok, phones: [ok.phones[0]] }).success).toBe(false);
    const same = [ok.phones[0], { number: '01712345678', whatsapp: false }];
    expect(listingPrivateSchema.safeParse({ ...ok, phones: same }).success).toBe(false);
    const noWa = ok.phones.map((p) => ({ ...p, whatsapp: false }));
    const r = listingPrivateSchema.safeParse({ ...ok, phones: noWa });
    expect(r.error.issues[0].message).toMatch(/WhatsApp/);
  });

  it('rejects a pin outside Bangladesh and bad numbers', () => {
    expect(listingPrivateSchema.safeParse({ ...ok, geo: { lat: 51.5, lng: -0.1 } }).success).toBe(
      false,
    );
    const bad = [{ number: '12345', whatsapp: true }, ok.phones[1]];
    expect(listingPrivateSchema.safeParse({ ...ok, phones: bad }).success).toBe(false);
  });
});

describe('locations', () => {
  it('derives the type from the key', () => {
    expect(locationType('chattogram')).toBe('division');
    expect(locationType('chattogram.cumilla')).toBe('district');
    expect(locationType('chattogram.cumilla.barura')).toBe('upazila');
    expect(locationType('chattogram.cumilla.adarsha_sadar.kandirpar')).toBe('area');
  });

  it('lets admins add only upazilas and areas', () => {
    const name = { en: 'New area', bn: '' };
    expect(adminCreateLocationSchema.safeParse({ parentKey: 'chattogram', name }).success).toBe(
      false,
    );
    expect(
      adminCreateLocationSchema.safeParse({ parentKey: 'chattogram.cumilla', name }).success,
    ).toBe(true);
  });
});

describe('public search query', () => {
  it('accepts search, filters, sorting and ignores empty strings', () => {
    const parsed = publicListingsQuerySchema.parse({
      q: '  Kandirpar  ',
      minRent: '10000',
      maxRent: '25000',
      availability: 'available',
      bedrooms: '2',
      furnishing: 'semi_furnished',
      tenantType: '',
      gender: '',
      sort: 'rent_asc',
    });
    expect(parsed.q).toBe('Kandirpar');
    expect(parsed.minRent).toBe(10000);
    expect(parsed.maxRent).toBe(25000);
    expect(parsed.bedrooms).toBe(2);
    expect(parsed.tenantType).toBeUndefined();
    expect(parsed.gender).toBeUndefined();
    expect(parsed.sort).toBe('rent_asc');
  });

  it('rejects minRent greater than maxRent', () => {
    expect(
      publicListingsQuerySchema.safeParse({ minRent: '30000', maxRent: '10000' }).success,
    ).toBe(false);
  });
});
