import mongoose from 'mongoose';
import {
  COMPLAINT_REASON_VALUES,
  COMPLAINT_REPORTER_ROLES,
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_VALUES,
  REQUESTABLE_VERIFICATION_LEVELS,
  VERIFICATION_STATUS,
  VERIFICATION_STATUS_VALUES,
  VERIFICATION_TARGET_VALUES,
} from '@pp/shared';

const verificationRequestSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: VERIFICATION_TARGET_VALUES, required: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null },
    requestedLevel: { type: String, enum: REQUESTABLE_VERIFICATION_LEVELS, required: true },
    note: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: VERIFICATION_STATUS_VALUES,
      default: VERIFICATION_STATUS.PENDING,
      index: true,
    },
    reviewNote: { type: String, default: '', trim: true, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

verificationRequestSchema.index({ status: 1, createdAt: 1 });
verificationRequestSchema.index({ owner: 1, createdAt: -1 });

export const VerificationRequest = mongoose.model('VerificationRequest', verificationRequestSchema);

const complaintSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null, index: true },
    listingOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reporterRole: {
      type: String,
      enum: COMPLAINT_REPORTER_ROLES,
      default: 'user',
      index: true,
    },
    reason: { type: String, enum: COMPLAINT_REASON_VALUES, required: true },
    subject: { type: String, default: '', trim: true, maxlength: 120 },
    details: { type: String, required: true, trim: true, maxlength: 1000 },
    attachmentUrl: { type: String, default: null },
    attachmentStorageKey: { type: String, default: null, select: false },
    status: {
      type: String,
      enum: COMPLAINT_STATUS_VALUES,
      default: COMPLAINT_STATUS.OPEN,
      index: true,
    },
    resolutionNote: { type: String, default: '', trim: true, maxlength: 500 },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
    // Admin-only working notes. Never sent to the reporter.
    internalNotes: {
      type: [
        {
          _id: false,
          text: { type: String, required: true, maxlength: 1000 },
          by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          at: { type: Date, required: true },
        },
      ],
      default: [],
    },
    // What admins did about it (warning, hiding the listing), for the record.
    actions: {
      type: [
        {
          _id: false,
          type: { type: String, required: true },
          note: { type: String, default: '' },
          by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          at: { type: Date, required: true },
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

complaintSchema.index({ status: 1, createdAt: 1 });
complaintSchema.index({ reason: 1, status: 1 });
complaintSchema.index({ reporter: 1, listing: 1 });

export const Complaint = mongoose.model('Complaint', complaintSchema);

/** A warning an admin gave a user after a complaint. Admin-only for now (no user inbox yet). */
const userWarningSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    complaint: { type: mongoose.Schema.Types.ObjectId, ref: 'Complaint', default: null },
    reason: { type: String, required: true, maxlength: 500 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const UserWarning = mongoose.model('UserWarning', userWarningSchema);
