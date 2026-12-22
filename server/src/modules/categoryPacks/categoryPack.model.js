import mongoose from 'mongoose';
import { CATEGORY_PACK_SLUGS, PACK_STATUS } from '@pp/shared';

/** A pack on sale: unlocks for one property type. Seeded from CATEGORY_PACKS; admins edit it. */
const packPlanSchema = new mongoose.Schema(
  {
    categorySlug: { type: String, enum: CATEGORY_PACK_SLUGS, required: true, unique: true },
    name: String,
    priceBdt: { type: Number, required: true, min: 1 },
    unlockLimit: { type: Number, required: true, min: 1 },
    validityDays: { type: Number, default: 30, min: 1 },
    isActive: { type: Boolean, default: true },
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

export const CategoryPackPlan = mongoose.model('CategoryPackPlan', packPlanSchema);

/** A pack a user bought: unlockLimit and price are copied, so later admin edits don't change it. */
const userPackSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'CategoryPackPlan', required: true },
    categorySlug: { type: String, enum: CATEGORY_PACK_SLUGS, required: true },
    name: String,
    priceBdt: { type: Number, required: true, min: 0 },
    unlockLimit: { type: Number, required: true, min: 1 },
    usedUnlocks: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: PACK_STATUS, default: 'active' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
userPackSchema.index({ user: 1, categorySlug: 1, status: 1, expiresAt: 1 });
userPackSchema.index({ status: 1, expiresAt: 1 });
userPackSchema.index({ user: 1, startedAt: -1 });

export const UserCategoryPack = mongoose.model('UserCategoryPack', userPackSchema);
