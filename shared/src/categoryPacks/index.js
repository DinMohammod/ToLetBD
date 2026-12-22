import { z } from 'zod';

/**
 * Category packs for seekers: a number of free unlocks for ONE property type, valid 30 days.
 * A pack never covers another type. Starting values: 5 unlocks at 20% off five single unlocks.
 * Copied to the database on first start (CategoryPackPlan); admins edit them.
 */
const pack = (categorySlug, priceBdt) => ({
  categorySlug,
  unlockLimit: 5,
  validityDays: 30,
  priceBdt,
  isActive: true,
});

export const CATEGORY_PACKS = Object.freeze([
  pack('family_house', 199),
  pack('apartment', 199),
  pack('bachelor', 119),
  pack('mess_hostel', 99),
  pack('duplex', 399),
  pack('shared', 119),
  pack('shop', 399),
  pack('showroom', 799),
  pack('office', 599),
  pack('restaurant_space', 599),
  pack('warehouse', 799),
  pack('cold_storage', 999),
  pack('community_center', 599),
  pack('auditorium', 599),
  pack('digital_billboard', 799),
  pack('manual_billboard', 599),
]);
export const CATEGORY_PACK_SLUGS = Object.freeze(CATEGORY_PACKS.map((p) => p.categorySlug));

export const PACK_STATUS = Object.freeze(['active', 'exhausted', 'expired']);
export const PACK_STATUS_LABELS = Object.freeze({
  active: 'Active',
  exhausted: 'Limit reached',
  expired: 'Expired',
});

export const CATEGORY_PACK_RULES = Object.freeze([
  'Each pack is valid ONLY for its own property type. A Flat pack never unlocks a Shop or a Billboard.',
  'A pack lasts 30 days from purchase. Unused unlocks expire with it and are not refunded.',
  'A property you already unlocked is always free to view again and never uses a pack unlock.',
  'No pack for that type, or no unlocks left? You can still unlock that one property with a single payment.',
  'You can hold several packs at once; the one ending soonest is used first.',
]);

export const buyPackSchema = z
  .object({ plan: z.enum(CATEGORY_PACK_SLUGS, { error: 'Pick a pack' }) })
  .strict();

export const adminUpdatePackSchema = z
  .object({
    name: z.string().trim().min(3).max(60),
    priceBdt: z.coerce.number().int().min(1, 'Price must be at least ৳1').max(100_000),
    unlockLimit: z.coerce.number().int().min(1, 'At least 1 unlock').max(500),
    validityDays: z.coerce.number().int().min(1).max(365),
    isActive: z.boolean(),
    note: z.string().trim().min(3, 'Explain why the pack changed').max(200),
  })
  .strict();
