import mongoose from 'mongoose';

/**
 * Sensitive photos (NID, selfie, ownership proof, house nameplate, complaint screenshots), encrypted
 * with the field key (AES-256-GCM) and kept in the database, so they survive a server restart and are
 * never reachable as files. Only lib/storage reads and writes this collection.
 */
const privateDocumentSchema = new mongoose.Schema(
  {
    _id: { type: String, match: /^[a-f0-9]{32}$/ },
    // The encrypted, base64-encoded WebP image (see lib/fieldCrypto).
    data: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

export const PrivateDocument = mongoose.model('PrivateDocument', privateDocumentSchema);
