import mongoose from 'mongoose';
import {
  CURRENCY,
  PAYMENT_STATUS,
  PAYMENT_STATUS_VALUES,
  SUBSCRIPTION_PLAN_SLUGS,
  UNLOCK_SOURCES,
} from '@pp/shared';

/**
 * One payment attempt: either a single unlock of a listing (kind "unlock") or a monthly credit plan
 * (kind "subscription"). Both go through the same gateways and the same server-side confirmation.
 */
const paymentSchema = new mongoose.Schema(
  {
    tranId: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // unlock: a seeker unlocks one listing. subscription: a seeker credit plan.
    // owner_subscription: an owner plan. featured: an owner boosts one listing.
    kind: {
      type: String,
      enum: ['unlock', 'subscription', 'owner_subscription', 'featured', 'category_pack'],
      default: 'unlock',
      index: true,
    },
    listing: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Listing',
      index: true,
      required() {
        return this.kind === 'unlock' || this.kind === 'featured';
      },
    },
    subcategoryKey: {
      type: String,
      required() {
        return this.kind === 'unlock';
      },
    },
    // Owner plan payments: which plan and what it does (subscribe, upgrade, renewal, downgrade).
    ownerPlanSlug: String,
    ownerSubAction: { type: String, enum: ['subscribe', 'upgrade', 'renewal', 'downgrade'] },
    // Featured add-on payments: which add-on.
    featuredPlanSlug: String,
    // Category pack payments: which property type's pack.
    packSlug: String,
    // Subscription payments: which plan, and whether it was an automatic renewal.
    planSlug: { type: String, enum: SUBSCRIPTION_PLAN_SLUGS },
    autoRenewal: { type: Boolean, default: false },
    amountBdt: { type: Number, required: true, min: 0 },
    currency: { type: String, default: CURRENCY },
    pricingVersion: { type: Number, required: true },
    provider: { type: String, enum: ['mock', 'sslcommerz', 'free'], required: true },
    status: { type: String, enum: PAYMENT_STATUS_VALUES, default: PAYMENT_STATUS.PENDING },
    providerSessionKey: String,
    providerValId: String,
    paidAt: Date,
    refundedAt: Date,
    failureReason: String,
  },
  { timestamps: true },
);

paymentSchema.index({ user: 1, listing: 1, createdAt: -1 });
// Revenue reports group paid payments by date and type.
paymentSchema.index({ status: 1, paidAt: -1 });
paymentSchema.index({ kind: 1, status: 1, paidAt: -1 });

export const Payment = mongoose.model('Payment', paymentSchema);

/** Permanent unlock grant: one record per (user, listing). */
const unlockSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    // How it was paid: single payment, a category pack (free unlock), legacy plan credit, or free type.
    amountBdt: { type: Number, required: true, min: 0 },
    source: { type: String, enum: UNLOCK_SOURCES, default: 'single' },
    creditTransaction: { type: mongoose.Schema.Types.ObjectId, ref: 'CreditTransaction' },
    categoryPack: { type: mongoose.Schema.Types.ObjectId, ref: 'UserCategoryPack' },
    // The listing's property type at unlock time (for history and pack reporting).
    categorySlug: String,
    // Set when an admin refunds the credit for this unlock (at most once).
    refundedAt: Date,
    pricingVersion: { type: Number, required: true },
  },
  { timestamps: true },
);

unlockSchema.index({ user: 1, listing: 1 }, { unique: true });

export const Unlock = mongoose.model('Unlock', unlockSchema);
