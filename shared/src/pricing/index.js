import { z } from 'zod';

export const CURRENCY = 'BDT';

export const UNLOCK_PRICE_LIMITS = Object.freeze({ min: 0, max: 10_000 });

/**
 * Starter unlock fees in BDT per subcategory (copied to DB on first start).
 * Admins can adjust any fee from /admin/pricing; every change is versioned and audited.
 */
export const DEFAULT_UNLOCK_PRICES = Object.freeze({
  // Residential
  family_house: 50,
  apartment: 50,
  bachelor: 30,
  mess_hostel: 25,
  duplex: 100,
  shared: 30,
  // Commercial
  shop: 100,
  showroom: 200,
  office: 150,
  restaurant_space: 150,
  warehouse: 200,
  cold_storage: 250,
  // Event
  community_center: 150,
  auditorium: 150,
  // Billboard
  digital_billboard: 200,
  manual_billboard: 150,
});

export const adminUpdatePriceSchema = z
  .object({
    amountBdt: z.coerce
      .number({ error: 'Enter a price in taka' })
      .int('Enter a whole number of taka')
      .min(UNLOCK_PRICE_LIMITS.min, 'Price cannot be negative')
      .max(UNLOCK_PRICE_LIMITS.max, 'Price is too high'),
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().min(3, 'Explain why the price changed').max(200),
  })
  .strict();

export const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  // Money returned to the payer. Counted in gross revenue and subtracted as a refund.
  REFUNDED: 'refunded',
});

export const PAYMENT_STATUS_VALUES = Object.freeze(Object.values(PAYMENT_STATUS));

export const mockCompletePaymentSchema = z
  .object({
    outcome: z.enum(['success', 'failed', 'cancelled']),
  })
  .strict();
