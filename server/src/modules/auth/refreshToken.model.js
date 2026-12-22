import mongoose from 'mongoose';

/**
 * Refresh tokens are opaque random strings; only their hash is stored. Tokens in one login session share a
 * familyId, so reuse of an already-rotated token revokes the whole family (stolen-token detection).
 */
const refreshTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    revokedReason: String,
    ipHash: String,
    userAgent: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
