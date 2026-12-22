import mongoose from 'mongoose';
import {
  DOC_VERIFICATION_STATUS,
  DOC_VERIFICATION_STATUS_VALUES,
  LIVENESS_PROMPT_KEYS,
  OWNERSHIP_DOC_TYPES,
} from '@pp/shared';

const statusField = {
  type: String,
  enum: DOC_VERIFICATION_STATUS_VALUES,
  default: DOC_VERIFICATION_STATUS.UNVERIFIED,
};
const reviewFields = {
  submittedAt: Date,
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewNote: { type: String, default: '', maxlength: 500 },
};

/**
 * One per owner or agent: the documents behind the ID Verified and Fully Verified badges.
 * The *Key fields point at encrypted files (lib/storage savePrivateDocument). They are never sent
 * to anyone but an admin, and only as image bytes through the admin document endpoint.
 */
const ownerVerificationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    identity: {
      status: statusField,
      nidFrontKey: { type: String, select: false },
      nidBackKey: { type: String, select: false },
      selfieKey: { type: String, select: false },
      livenessPrompt: { type: String, enum: LIVENESS_PROMPT_KEYS },
      ...reviewFields,
    },
    ownership: {
      status: statusField,
      docType: { type: String, enum: OWNERSHIP_DOC_TYPES },
      documentKey: { type: String, select: false },
      ...reviewFields,
    },
    // The prompt the owner must follow in their next selfie.
    nextLivenessPrompt: { type: String, enum: LIVENESS_PROMPT_KEYS },
  },
  { timestamps: true },
);

ownerVerificationSchema.index({ 'identity.status': 1, 'identity.submittedAt': 1 });
ownerVerificationSchema.index({ 'ownership.status': 1, 'ownership.submittedAt': 1 });

export const OwnerVerification = mongoose.model('OwnerVerification', ownerVerificationSchema);
