import mongoose from 'mongoose';

/** Append-only audit trail of security-relevant and admin actions. Updates and deletes are blocked. */
const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    action: { type: String, required: true, index: true },
    targetType: String,
    targetId: String,
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipHash: String,
    userAgent: String,
    requestId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

auditLogSchema.index({ createdAt: -1 });

const blocked = function blocked() {
  throw new Error('Audit log entries are immutable');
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
  auditLogSchema.pre(op, blocked);
}
auditLogSchema.pre('save', function preventEdit() {
  if (!this.isNew) throw new Error('Audit log entries are immutable');
});

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
