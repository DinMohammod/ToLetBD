import mongoose from 'mongoose';

/**
 * One place in the hierarchy division > district > upazila > area.
 * key is the dotted path (e.g. chattogram.cumilla.barura), so ancestors are known from the key.
 */
const locationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    parentKey: { type: String, default: null, index: true },
    depth: { type: Number, required: true, min: 1, max: 4 },
    name: {
      en: { type: String, required: true },
      bn: { type: String, default: '' },
    },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Location = mongoose.model('Location', locationSchema);
