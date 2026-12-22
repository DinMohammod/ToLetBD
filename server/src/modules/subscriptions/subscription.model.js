import mongoose from 'mongoose';
import {
  CREDIT_TX_TYPES,
  SUBSCRIPTION_PLAN_SLUGS,
  SUBSCRIPTION_STATUS,
  SUBSCRIPTION_STATUS_VALUES,
} from '@pp/shared';

/** A monthly credit plan. Seeded from SUBSCRIPTION_PLANS in @pp/shared. */
const planSchema = new mongoose.Schema(
  {
    slug: { type: String, enum: SUBSCRIPTION_PLAN_SLUGS, required: true, unique: true },
    name: { type: String, required: true },
    priceBdt: { type: Number, required: true, min: 0 },
    creditBdt: { type: Number, required: true, min: 0 },
    bonusBdt: { type: Number, required: true, min: 0 },
    validityDays: { type: Number, required: true, min: 1 },
    prioritySupport: { type: Boolean, default: false },
    isPopular: { type: Boolean, default: false },
    support: String,
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    // Admin edits: each one bumps the version (guards against two admins saving at once).
    version: { type: Number, default: 1 },
    history: {
      type: [
        {
          _id: false,
          version: Number,
          priceBdt: Number,
          creditBdt: Number,
          isActive: Boolean,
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

export const SubscriptionPlan = mongoose.model('SubscriptionPlan', planSchema);

/** One 30-day cycle of a plan for one user. At most one is active per user. */
const userSubscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    planSlug: { type: String, enum: SUBSCRIPTION_PLAN_SLUGS, required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    status: {
      type: String,
      enum: SUBSCRIPTION_STATUS_VALUES,
      default: SUBSCRIPTION_STATUS.ACTIVE,
    },
    totalCredit: { type: Number, required: true, min: 0 },
    remainingCredit: { type: Number, required: true, min: 0 },
    carryForwardCredit: { type: Number, default: 0, min: 0 },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    autoRenew: { type: Boolean, default: true },
    cancelledAt: Date,
    endedAt: Date,
    // Set by the renewal job when it handles this cycle's end, so it is handled once.
    renewalHandledAt: { type: Date, default: null },
    renewalFailureReason: String,
  },
  { timestamps: true },
);

// One active cycle per user, enforced by the database.
userSubscriptionSchema.index(
  { user: 1 },
  {
    unique: true,
    partialFilterExpression: { status: SUBSCRIPTION_STATUS.ACTIVE },
    name: 'one_active_per_user',
  },
);
userSubscriptionSchema.index({ status: 1, expiresAt: 1, renewalHandledAt: 1 });
userSubscriptionSchema.index({ user: 1, startedAt: -1 });

export const UserSubscription = mongoose.model('UserSubscription', userSubscriptionSchema);

/** The credit ledger: every change to a user's credit, with the balance after it. */
const creditTransactionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'UserSubscription' },
    type: { type: String, enum: CREDIT_TX_TYPES, required: true },
    // Positive adds credit, negative removes it.
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    note: { type: String, default: '', maxlength: 300 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

creditTransactionSchema.index({ user: 1, createdAt: -1 });

export const CreditTransaction = mongoose.model('CreditTransaction', creditTransactionSchema);
