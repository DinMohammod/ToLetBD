import { z } from 'zod';

/** The four income streams, in a fixed order (it is also the chart colour order). */
export const REVENUE_SOURCES = Object.freeze([
  'user_unlock',
  'user_subscription',
  'owner_subscription',
  'featured_addon',
]);
export const REVENUE_SOURCE_LABELS = Object.freeze({
  user_unlock: 'User single unlocks',
  user_subscription: 'User subscriptions',
  owner_subscription: 'Owner subscriptions',
  featured_addon: 'Featured add-ons',
});
/** Which payment kinds make up each stream. Old credit plans count as user subscriptions. */
export const REVENUE_SOURCE_KINDS = Object.freeze({
  user_unlock: ['unlock'],
  user_subscription: ['category_pack', 'subscription'],
  owner_subscription: ['owner_subscription'],
  featured_addon: ['featured'],
});
export const REVENUE_GRANULARITIES = Object.freeze(['daily', 'monthly', 'yearly']);

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const range = {
  from: ymd.optional(),
  to: ymd.optional(),
};

export const revenueSummaryQuerySchema = z
  .object({ period: z.enum(REVENUE_GRANULARITIES).default('monthly'), ...range })
  .strict();

export const revenueChartQuerySchema = z
  .object({
    granularity: z.enum(REVENUE_GRANULARITIES).default('monthly'),
    source: z.enum(['all', ...REVENUE_SOURCES]).default('all'),
    ...range,
  })
  .strict();

export const revenueLedgerQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    source: z.enum(['all', ...REVENUE_SOURCES]).default('all'),
    role: z.enum(['all', 'user', 'owner']).default('all'),
    status: z.enum(['all', 'paid', 'refunded']).default('all'),
    search: z.string().trim().max(80).optional(),
    ...range,
  })
  .strict();
