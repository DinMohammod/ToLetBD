import mongoose from 'mongoose';
import { AVAILABILITY_VALUES } from '@pp/shared';

/**
 * In-app availability check-in scheduled 2 hours after a listing unlock, with one reminder 24 hours
 * later if unanswered (decision 20). No SMS is ever sent.
 */
const availabilityNotificationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    unlock: { type: mongoose.Schema.Types.ObjectId, ref: 'Unlock', unique: true, sparse: true },
    type: {
      type: String,
      enum: ['post_unlock_availability'],
      default: 'post_unlock_availability',
    },
    notifyAt: { type: Date, required: true },
    remindAt: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'answered', 'dismissed'], default: 'pending' },
    answeredAvailability: { type: String, enum: AVAILABILITY_VALUES },
    answeredAt: Date,
    // Set once the email copy of this check-in was handled (sent, skipped or failed), so it goes once.
    emailedAt: { type: Date, default: null },
    emailResult: { type: String, enum: ['sent', 'skipped', 'failed'] },
  },
  { timestamps: true },
);

availabilityNotificationSchema.index({ owner: 1, status: 1, notifyAt: -1 });
availabilityNotificationSchema.index({ listing: 1, status: 1 });
availabilityNotificationSchema.index({ status: 1, emailedAt: 1, notifyAt: 1 });

export const AvailabilityNotification = mongoose.model(
  'AvailabilityNotification',
  availabilityNotificationSchema,
);
