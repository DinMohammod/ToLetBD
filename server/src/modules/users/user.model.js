import mongoose from 'mongoose';
import {
  ROLE_VALUES,
  ROLES,
  USER_STATUS,
  VERIFICATION_LEVEL,
  VERIFICATION_LEVEL_VALUES,
} from '@pp/shared';

const twoFactorSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    secretEnc: { type: String, select: false },
    pendingSecretEnc: { type: String, select: false },
    lastUsedStep: { type: Number, default: 0 },
    enabledAt: Date,
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, match: /^01[3-9]\d{8}$/ },
    contactPhone: { type: String, match: /^01[3-9]\d{8}$/, default: null },
    whatsappPhone: { type: String, match: /^01[3-9]\d{8}$/, default: null },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    roles: {
      type: [{ type: String, enum: ROLE_VALUES }],
      default: [ROLES.USER],
      validate: {
        validator: (v) => v.includes(ROLES.USER),
        message: 'Every account keeps the user role',
      },
    },
    status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE },
    phoneVerified: { type: Boolean, default: false },
    phoneVerifiedAt: Date,
    emailVerified: { type: Boolean, default: false },
    emailVerifiedAt: Date,
    verificationLevel: {
      type: String,
      enum: VERIFICATION_LEVEL_VALUES,
      default: VERIFICATION_LEVEL.NONE,
    },
    verifiedAt: Date,
    avatarUrl: { type: String, default: null },
    avatarStorageKey: { type: String, select: false },
    tokenVersion: { type: Number, default: 0 },
    failedLoginCount: { type: Number, default: 0 },
    lockUntil: Date,
    lastLoginAt: Date,
    twoFactor: { type: twoFactorSchema, default: () => ({}) },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.failedLoginCount;
        delete ret.lockUntil;
        delete ret.avatarStorageKey;
        ret.twoFactorEnabled = Boolean(ret.twoFactor?.enabled);
        delete ret.twoFactor;
        return ret;
      },
    },
  },
);

userSchema.pre('validate', function requireContact() {
  if (!this.phone && !this.email) {
    this.invalidate('email', 'Email or mobile number is required');
  }
});

userSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: 'string' } } },
);
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
);
userSchema.index({ roles: 1 });
userSchema.index({ name: 'text' });

userSchema.methods.hasRole = function hasRole(role) {
  return this.roles.includes(role);
};

export const User = mongoose.model('User', userSchema);
