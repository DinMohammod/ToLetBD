import mongoose from 'mongoose';
import {
  FEATURE_LEVELS,
  FEATURED_PLAN_SLUGS,
  OWNER_PLAN_SLUGS,
  OWNER_SUB_STATUS,
  OWNER_SUB_TX_TYPES,
} from '@pp/shared';

const level = { type: String, enum: FEATURE_LEVELS, default: 'none' };

/** An owner plan. Seeded from OWNER_PLANS in @pp/shared; admins edit it. */
const ownerPlanSchema = new mongoose.Schema(
  {
    slug: { type: String, enum: OWNER_PLAN_SLUGS, required: true, unique: true },
    name: { type: String, required: true },
    priceBdt: { type: Number, required: true, min: 0 },
    validityDays: { type: Number, default: 30 },
    activeListingLimit: { type: Number, required: true, min: 1 },
    maxImagesPerListing: { type: Number, required: true, min: 1 },
    maxVideosPerListing: { type: Number, required: true, min: 0 },
    listingManagementLevel: level,
    availabilityLevel: level,
    visitRequestMgmt: { type: Boolean, default: true },
    leadAnalyticsLevel: level,
    listingPerformanceLevel: level,
    maxManagers: { type: Number, default: 1 },
    prioritySupport: { type: Boolean, default: false },
    bulkManagement: { type: Boolean, default: false },
    advancedReporting: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    history: {
      type: [
        {
          _id: false,
          changes: mongoose.Schema.Types.Mixed,
          note: String,
          changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          changedAt: Date,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

export const OwnerSubscriptionPlan = mongoose.model('OwnerSubscriptionPlan', ownerPlanSchema);

/**
 * A paid plan cycle for one owner. No active cycle means the Free plan.
 * A downgrade is stored on the cycle and starts when it ends (scheduledDowngradePlan).
 */
const ownerSubscriptionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'OwnerSubscriptionPlan', required: true },
    planSlug: { type: String, enum: OWNER_PLAN_SLUGS, required: true },
    status: { type: String, enum: OWNER_SUB_STATUS, default: 'active' },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    autoRenew: { type: Boolean, default: false },
    scheduledDowngradePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'OwnerSubscriptionPlan' },
    scheduledDowngradeSlug: { type: String, enum: OWNER_PLAN_SLUGS },
    // A downgrade to a paid plan is paid when it is scheduled.
    scheduledDowngradePayment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    cancelledAt: Date,
    endedAt: Date,
    endReason: String,
    renewalHandledAt: { type: Date, default: null },
  },
  { timestamps: true },
);
ownerSubscriptionSchema.index(
  { owner: 1 },
  { unique: true, partialFilterExpression: { status: 'active' }, name: 'one_active_owner_plan' },
);
ownerSubscriptionSchema.index({ status: 1, expiresAt: 1, renewalHandledAt: 1 });
ownerSubscriptionSchema.index({ owner: 1, startedAt: -1 });

export const OwnerSubscription = mongoose.model('OwnerSubscription', ownerSubscriptionSchema);

/** Every subscribe, upgrade, downgrade, renewal and cancellation, paid or not. */
const ownerSubTxSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'OwnerSubscriptionPlan' },
    planSlug: { type: String, enum: OWNER_PLAN_SLUGS },
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'OwnerSubscription' },
    type: { type: String, enum: OWNER_SUB_TX_TYPES, required: true },
    amountBdt: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['paid', 'failed', 'pending'], default: 'paid' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    note: { type: String, default: '', maxlength: 300 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
ownerSubTxSchema.index({ createdAt: -1 });

export const OwnerSubscriptionTransaction = mongoose.model(
  'OwnerSubscriptionTransaction',
  ownerSubTxSchema,
);

/** A paid boost for one listing. Several can stack: each starts when the previous one ends. */
const featuredAddonSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    planSlug: { type: String, enum: FEATURED_PLAN_SLUGS, required: true },
    priceBdt: { type: Number, required: true, min: 0 },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ['active', 'expired'], default: 'active' },
  },
  { timestamps: true },
);
featuredAddonSchema.index({ status: 1, expiresAt: 1 });

export const FeaturedListingAddon = mongoose.model('FeaturedListingAddon', featuredAddonSchema);
