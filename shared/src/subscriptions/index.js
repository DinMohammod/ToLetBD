import { z } from 'zod';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');

/**
 * Monthly credit plans. Credit is spent on unlocks at each property type's unlock price; no plan
 * gives unlimited unlocks. Copied to the database on first start (SubscriptionPlan).
 */
export const SUBSCRIPTION_PLANS = Object.freeze([
  {
    slug: 'basic',
    name: 'Basic',
    priceBdt: 299,
    creditBdt: 330,
    bonusBdt: 31,
    validityDays: 30,
    prioritySupport: false,
    isPopular: false,
    support: 'Basic support',
    order: 1,
  },
  {
    slug: 'standard',
    name: 'Standard',
    priceBdt: 599,
    creditBdt: 690,
    bonusBdt: 91,
    validityDays: 30,
    prioritySupport: false,
    isPopular: true,
    support: 'Standard support',
    order: 2,
  },
  {
    slug: 'premium',
    name: 'Premium',
    priceBdt: 999,
    creditBdt: 1200,
    bonusBdt: 201,
    validityDays: 30,
    prioritySupport: true,
    isPopular: false,
    support: 'Priority support',
    order: 3,
  },
]);
export const SUBSCRIPTION_PLAN_SLUGS = Object.freeze(SUBSCRIPTION_PLANS.map((p) => p.slug));

/** Included in every plan. */
export const SUBSCRIPTION_FEATURES = Object.freeze([
  'Unlimited visit requests',
  'Unlimited favourite properties',
  'Unlimited search and filters',
  'Unlock history',
]);

/** On a consecutive renewal, this share of the unused credit moves into the new month. */
export const CARRY_FORWARD_RATE = 0.25;
export const carryForwardOf = (unusedCredit) =>
  Math.floor(Math.max(0, unusedCredit) * CARRY_FORWARD_RATE);

/** How many unlocks a credit amount buys at a given price. */
export const unlocksFor = (creditBdt, priceBdt) =>
  priceBdt > 0 ? Math.floor(creditBdt / priceBdt) : null;

export const SUBSCRIPTION_STATUS = Object.freeze({
  ACTIVE: 'active',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
});
export const SUBSCRIPTION_STATUS_VALUES = Object.freeze(Object.values(SUBSCRIPTION_STATUS));

export const CREDIT_TX_TYPES = Object.freeze([
  'purchase',
  'renewal',
  'carry_forward',
  'unlock_deduct',
  'refund',
  'expire',
]);
export const CREDIT_TX_LABELS = Object.freeze({
  purchase: 'Plan purchased',
  renewal: 'Plan renewed',
  carry_forward: 'Carried forward (25%)',
  unlock_deduct: 'Property unlocked',
  refund: 'Refund by admin',
  expire: 'Credit expired',
});

/** How an unlock was paid. 'pack' = free via a category pack; 'credit' = old credit plans. */
export const UNLOCK_SOURCES = Object.freeze(['single', 'pack', 'credit', 'free']);

export const CREDIT_REFUND_REASONS = Object.freeze({
  erroneous_deduction: 'Charged by mistake',
  fake_listing: 'Verified fake listing',
  wrong_contact: 'Wrong contact information',
});

/** Short rules shown with the plans. */
export const SUBSCRIPTION_RULES = Object.freeze([
  'Credit is valid for 30 days from the day you subscribe.',
  'No plan gives unlimited unlocks: each unlock uses credit equal to that property type’s unlock price.',
  'A property you already unlocked never costs credit again.',
  'Unused credit expires at the end of the 30 days and is not refunded as cash.',
  'Renew while your plan is active (or let it auto-renew) and 25% of your unused credit carries into the new month.',
]);

export const subscribeSchema = z
  .object({ plan: z.enum(SUBSCRIPTION_PLAN_SLUGS, { error: 'Pick a plan' }) })
  .strict();

export const autoRenewSchema = z.object({ autoRenew: z.boolean() }).strict();

export const adminCreditRefundSchema = z
  .object({
    userId: objectId,
    listingId: objectId,
    reason: z.enum(Object.keys(CREDIT_REFUND_REASONS), { error: 'Pick a reason' }),
    note: z.string().trim().min(5, 'Explain the refund (at least 5 characters)').max(300),
    // Defaults to the full amount that unlock cost.
    amountBdt: z.number().int().min(1).optional(),
  })
  .strict();

/** Admin edit of a plan. Bonus is worked out (credit − price). Applies to new purchases only. */
export const adminUpdatePlanSchema = z
  .object({
    priceBdt: z.coerce
      .number()
      .int('Whole taka only')
      .min(1, 'Price must be at least ৳1')
      .max(100_000),
    creditBdt: z.coerce
      .number()
      .int('Whole taka only')
      .min(1, 'Credit must be at least ৳1')
      .max(1_000_000),
    support: z.string().trim().min(2).max(60),
    prioritySupport: z.boolean(),
    isPopular: z.boolean(),
    isActive: z.boolean(),
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().min(3, 'Explain why the plan changed').max(200),
  })
  .strict()
  .refine((v) => v.creditBdt >= v.priceBdt, {
    path: ['creditBdt'],
    message: 'Credit should be at least the price, or the plan costs more than single unlocks',
  });
