import mongoose from 'mongoose';

const localized = {
  en: { type: String, required: true, trim: true },
  bn: { type: String, default: '', trim: true },
};

const categorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    name: localized,
    icon: String,
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

/**
 * A subcategory and a copy of its current form, so listing pages can read the form in one query.
 * The full history lives in FormVersion; fields here always equal the FormVersion with currentVersion.
 * Fields are validated with the shared Zod rules before they are saved.
 */
const subcategorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    categoryKey: { type: String, required: true, index: true },
    name: localized,
    icon: String,
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    priceUnits: { type: [String], default: ['month'] },
    currentVersion: { type: Number, required: true, min: 1 },
    fields: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

/**
 * Every saved version of a subcategory's form. Listings record the version they were filled in with,
 * so editing a form never breaks existing listings. Versions are never changed or deleted.
 */
const formVersionSchema = new mongoose.Schema(
  {
    subcategoryKey: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    fields: { type: [mongoose.Schema.Types.Mixed], required: true },
    note: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

formVersionSchema.index({ subcategoryKey: 1, version: -1 }, { unique: true });

const immutable = function immutable() {
  throw new Error('Form versions are immutable');
};
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'findOneAndReplace',
]) {
  formVersionSchema.pre(op, immutable);
}
formVersionSchema.pre('save', function preventEdit() {
  if (!this.isNew) throw new Error('Form versions are immutable');
});

export const Category = mongoose.model('Category', categorySchema);
export const Subcategory = mongoose.model('Subcategory', subcategorySchema);
export const FormVersion = mongoose.model('FormVersion', formVersionSchema);
