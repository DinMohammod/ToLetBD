import mongoose from 'mongoose';

/** One-time email verification tokens are stored only as keyed hashes and expire automatically (TTL index). */
const emailTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    consumedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

emailTokenSchema.index({ email: 1, createdAt: -1 });
// Keep records 24 h after expiry so hourly send limits can be counted, then MongoDB deletes them.
emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const EmailToken = mongoose.model('EmailToken', emailTokenSchema);
