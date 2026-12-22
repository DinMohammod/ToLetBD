import mongoose from 'mongoose';
import { CURRENCY } from '@pp/shared';

const priceHistorySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    amountBdt: { type: Number, required: true, min: 0 },
    note: { type: String, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    changedAt: { type: Date, required: true },
  },
  { _id: false },
);

/**
 * Unlock fee in BDT for one subcategory. Every change bumps version and appends to history
 * so pricing changes remain auditable and protected against concurrent edits.
 */
const unlockPriceSchema = new mongoose.Schema(
  {
    subcategoryKey: { type: String, required: true, unique: true },
    categoryKey: { type: String, required: true, index: true },
    amountBdt: { type: Number, required: true, min: 0 },
    currency: { type: String, default: CURRENCY },
    version: { type: Number, default: 1, min: 1 },
    lastNote: { type: String, default: 'Initial default price' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    history: { type: [priceHistorySchema], default: [] },
  },
  { timestamps: true },
);

export const UnlockPrice = mongoose.model('UnlockPrice', unlockPriceSchema);
