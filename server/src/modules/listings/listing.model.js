import mongoose from 'mongoose';
import {
  AVAILABILITY,
  AVAILABILITY_VALUES,
  LISTING_STATUS,
  POSTER_TYPE_VALUES,
  LISTING_STATUS_VALUES,
  VERIFICATION_LEVEL,
  VERIFICATION_LEVEL_VALUES,
} from '@pp/shared';

const photoSchema = new mongoose.Schema({
  storageKey: { type: String, required: true },
  url: { type: String, required: true },
  thumbUrl: { type: String, required: true },
  width: Number,
  height: Number,
});

/**
 * The public part of a listing. Exact address, map position and phone numbers are NOT here:
 * they live encrypted in ListingPrivate so a query on listings can never leak them.
 */
const listingSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    subcategoryKey: { type: String, required: true },
    categoryKey: { type: String, required: true },
    formVersion: { type: Number, required: true },
    title: String,
    description: String,
    rent: { amount: Number, unit: String },
    availableFrom: String,
    location: { key: String, path: [String] },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    photos: { type: [photoSchema], default: [] },
    hasPrivate: { type: Boolean, default: false },
    // Direct owner or agent/caretaker; null for listings made before this was asked.
    postedBy: { type: String, enum: POSTER_TYPE_VALUES.concat([null]), default: null },
    // Only whether a nameplate photo exists. The photo itself is in ListingPrivate, encrypted.
    hasNameplate: { type: Boolean, default: false },

    status: { type: String, enum: LISTING_STATUS_VALUES, default: LISTING_STATUS.DRAFT },
    availability: { type: String, enum: AVAILABILITY_VALUES, default: AVAILABILITY.AVAILABLE },
    availabilityUpdatedAt: Date,
    // Last time the owner confirmed the property is still available.
    lastConfirmedAt: Date,
    // Featured add-on: shown first in search until this time. Cleared by the job when it passes.
    featuredUntil: { type: Date, default: null },
    // Why a listing is hidden: the owner hid it, or it went over the owner's plan limit.
    hiddenReason: { type: String, enum: ['owner', 'plan_limit', null], default: null },
    verificationLevel: {
      type: String,
      enum: VERIFICATION_LEVEL_VALUES,
      default: VERIFICATION_LEVEL.NONE,
    },
    verifiedAt: Date,
    viewCount: { type: Number, default: 0 },

    // Each change to what renters see raises revision. An approval is for one revision only.
    revision: { type: Number, default: 1 },
    approvedRevision: { type: Number, default: null },
    submittedAt: Date,
    publishedAt: Date,
    firstPublishedAt: Date,
    reviewedAt: Date,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    rejectionReason: String,
  },
  { timestamps: true, minimize: false },
);

listingSchema.index({ owner: 1, updatedAt: -1 });
listingSchema.index({ status: 1, submittedAt: 1 });
listingSchema.index({ status: 1, subcategoryKey: 1, publishedAt: -1 });
listingSchema.index({ status: 1, categoryKey: 1, publishedAt: -1 });
listingSchema.index({ status: 1, 'location.path': 1, publishedAt: -1 });
listingSchema.index({ status: 1, 'rent.amount': 1, publishedAt: -1 });
listingSchema.index({ status: 1, availability: 1, publishedAt: -1 });
listingSchema.index({ status: 1, featuredUntil: -1, publishedAt: -1 });
listingSchema.index({ owner: 1, status: 1, availability: 1 });

export const Listing = mongoose.model('Listing', listingSchema);

/** Locked information, every value encrypted (AES-256-GCM, see lib/fieldCrypto.js). */
const listingPrivateSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, unique: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    phones: [{ _id: false, number: String, whatsapp: Boolean }],
    address: String,
    geo: String,
    // House or building nameplate photo: encrypted file key, shown only after unlock.
    nameplateKey: String,
  },
  { timestamps: true },
);

export const ListingPrivate = mongoose.model('ListingPrivate', listingPrivateSchema);
