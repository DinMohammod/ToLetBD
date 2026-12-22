import mongoose from 'mongoose';
import { OTP_PURPOSE } from '@pp/shared';

/** One-time codes are stored only as keyed hashes and expire automatically (TTL index). */
const otpSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true },
    purpose: { type: String, enum: Object.values(OTP_PURPOSE), required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    consumedAt: Date,
    // The account that asked for the code, when signed in (changing the mobile number).
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

otpSchema.index({ phone: 1, purpose: 1, createdAt: -1 });
// Per-account daily caps on number-change codes.
otpSchema.index({ user: 1, purpose: 1, createdAt: -1 }, { sparse: true });
// Keep records 24 h after expiry so hourly send limits can be counted, then MongoDB deletes them.
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const Otp = mongoose.model('Otp', otpSchema);
