import mongoose from 'mongoose';
import { REVIEW_TAG_KEYS } from '@pp/shared';

/** A past or current tenant's review of a property. One per user per listing. */
const reviewSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, maxlength: 1000 },
    tags: { type: [{ type: String, enum: REVIEW_TAG_KEYS }], default: [] },
  },
  { timestamps: true },
);

reviewSchema.index({ listing: 1, user: 1 }, { unique: true });
reviewSchema.index({ listing: 1, createdAt: -1 });

export const Review = mongoose.model('Review', reviewSchema);
