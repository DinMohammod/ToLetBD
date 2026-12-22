import mongoose from 'mongoose';

/**
 * Daily allowance for changing the sign-in mobile number: one record per account, holding the
 * account's number-change sends of the last 24 hours. Reservations are made with one atomic update
 * on this record (see users.routes.js), so simultaneous requests can't get past the caps.
 *
 * Target numbers are never stored: phoneHash is a keyed HMAC of the normalised number (secret
 * OTP_PEPPER), so the same number always gives the same hash and distinct numbers can be counted.
 * kv is the key version, in case the secret is ever rotated.
 */
const phoneChangeQuotaSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  sends: {
    type: [
      {
        _id: false,
        rid: { type: String, required: true },
        phoneHash: { type: String, required: true },
        kv: { type: Number, default: 1 },
        at: { type: Date, required: true },
      },
    ],
    default: [],
  },
  // Result of the most recent reservation attempt (read from the same atomic update).
  lastOk: { type: Boolean, default: false },
});

export const PhoneChangeQuota = mongoose.model('PhoneChangeQuota', phoneChangeQuotaSchema);
