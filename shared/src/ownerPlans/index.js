import { z } from 'zod';

/**
 * Owner plans: how many listings an owner can keep live, media per listing, and tools. They never
 * make a listing's contact details free for seekers and never include a verification badge.
 * Copied to the database on first start (OwnerSubscriptionPlan); admins edit them there.
 */
const plan = (p) => ({ validityDays: 30, visitRequestMgmt: true, bulkManagement: false, ...p });

export const OWNER_PLANS = Object.freeze([
  plan({
    slug: 'free',
    name: 'Free',
    priceBdt: 0,
    activeListingLimit: 1,
    maxImagesPerListing: 5,
    maxVideosPerListing: 0,
    listingManagementLevel: 'basic',
    availabilityLevel: 'basic',
    leadAnalyticsLevel: 'none',
    listingPerformanceLevel: 'none',
    maxManagers: 1,
    prioritySupport: false,
    isActive: true,
    order: 0,
  }),
  plan({
    slug: 'starter',
    name: 'Starter',
    priceBdt: 299,
    activeListingLimit: 5,
    maxImagesPerListing: 10,
    maxVideosPerListing: 1,
    listingManagementLevel: 'standard',
    availabilityLevel: 'standard',
    leadAnalyticsLevel: 'basic',
    listingPerformanceLevel: 'basic',
    maxManagers: 1,
    prioritySupport: false,
    isActive: true,
    order: 1,
  }),
  plan({
    slug: 'growth',
    name: 'Growth',
    priceBdt: 699,
    activeListingLimit: 15,
    maxImagesPerListing: 15,
    maxVideosPerListing: 2,
    listingManagementLevel: 'standard',
    availabilityLevel: 'standard',
    leadAnalyticsLevel: 'standard',
    listingPerformanceLevel: 'standard',
    maxManagers: 2,
    prioritySupport: false,
    isActive: true,
    order: 2,
  }),
  plan({
    slug: 'professional',
    name: 'Professional',
    priceBdt: 1499,
    activeListingLimit: 50,
    maxImagesPerListing: 20,
    maxVideosPerListing: 3,
    listingManagementLevel: 'advanced',
    availabilityLevel: 'advanced',
    leadAnalyticsLevel: 'advanced',
    listingPerformanceLevel: 'advanced',
    maxManagers: 5,
    prioritySupport: true,
    isActive: true,
    order: 3,
  }),
  plan({
    slug: 'enterprise',
    name: 'Enterprise',
    priceBdt: 2999,
    activeListingLimit: 100,
    maxImagesPerListing: 30,
    maxVideosPerListing: 5,
    listingManagementLevel: 'advanced',
    availabilityLevel: 'advanced',
    leadAnalyticsLevel: 'advanced',
    listingPerformanceLevel: 'advanced',
    maxManagers: 10,
    prioritySupport: true,
    bulkManagement: true,
    advancedReporting: true,
    isActive: false,
    order: 4,
  }),
]);
export const OWNER_PLAN_SLUGS = Object.freeze(OWNER_PLANS.map((p) => p.slug));
export const FREE_OWNER_PLAN = 'free';
export const FEATURE_LEVELS = Object.freeze(['none', 'basic', 'standard', 'advanced']);

/** Separate add-on: puts one listing at the top of search for a while. */
export const FEATURED_PLANS = Object.freeze([
  { slug: 'boost', name: 'Boost', durationDays: 7, priceBdt: 99 },
  { slug: 'popular', name: 'Popular', durationDays: 15, priceBdt: 179 },
  { slug: 'premium', name: 'Premium', durationDays: 30, priceBdt: 299 },
]);
export const FEATURED_PLAN_SLUGS = Object.freeze(FEATURED_PLANS.map((p) => p.slug));

export const OWNER_SUB_STATUS = Object.freeze(['active', 'expired', 'cancelled']);
export const OWNER_SUB_TX_TYPES = Object.freeze([
  'subscribe',
  'upgrade',
  'downgrade',
  'renewal',
  'cancellation',
]);

export const OWNER_PLAN_RULES = Object.freeze([
  'Each plan lasts 30 days.',
  'Active listings are live and not rented. Listings waiting for review also use a slot.',
  'Upgrades start straight away. Downgrades start when your current 30 days end.',
  'When a paid plan ends you go back to Free: one listing stays live, the others are unpublished (hidden), never deleted. Subscribe again to show them.',
  'Plans do not include a verification badge: that comes only from document checks.',
  'Seekers still pay their own unlock fee to see your contact details, on every plan.',
]);

export const ownerSubscribeSchema = z
  .object({ plan: z.enum(OWNER_PLAN_SLUGS, { error: 'Pick a plan' }) })
  .strict();

export const featureListingSchema = z
  .object({ plan: z.enum(FEATURED_PLAN_SLUGS, { error: 'Pick a featured plan' }) })
  .strict();

const count = (max) => z.coerce.number().int().min(0).max(max);

export const adminUpdateOwnerPlanSchema = z
  .object({
    priceBdt: count(100_000),
    activeListingLimit: z.coerce.number().int().min(1).max(10_000),
    maxImagesPerListing: z.coerce.number().int().min(1).max(30),
    maxVideosPerListing: count(20),
    maxManagers: z.coerce.number().int().min(1).max(100),
    prioritySupport: z.boolean(),
    isActive: z.boolean(),
    note: z.string().trim().min(3, 'Explain why the plan changed').max(200),
  })
  .strict();

export const adminOwnerSubsQuerySchema = z
  .object({
    status: z.enum(OWNER_SUB_STATUS).optional(),
    plan: z.enum(OWNER_PLAN_SLUGS).optional(),
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
