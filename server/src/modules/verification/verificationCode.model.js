import mongoose from 'mongoose';
import { VERIFICATION_PURPOSE } from '@pp/shared';

/**
 * One-time codes sent through a channel ('email' now, 'sms' once an SMS gateway is added).
 * Only a keyed hash of the code is stored; records expire automatically (TTL index).
 */
const verificationCodeSchema = new mongoose.Schema(
  {
    channel: { type: String, enum: ['email', 'sms'], required: true },
    // The address the code was sent to: a lower-cased email or a normalized mobile number.
    target: { type: String, required: true },
    purpose: { type: String, enum: Object.values(VERIFICATION_PURPOSE), required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

verificationCodeSchema.index({ channel: 1, target: 1, purpose: 1, createdAt: -1 });
// Kept 24 h after expiry so the hourly send cap can be counted, then MongoDB deletes them.
verificationCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const VerificationCode = mongoose.model('VerificationCode', verificationCodeSchema);
