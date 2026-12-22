import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze([
  'complaint_update', // an admin changed the status of, or replied to, the reporter's complaint
  'visit_update', // an owner accepted, declined or completed the seeker's visit request
  'visit_request', // a seeker asked the owner for a visit
]);

/**
 * The in-app inbox (bell in the navbar). One document per message to one recipient. Separate from
 * AvailabilityNotification, the owner's scheduled "is it still available?" check-ins.
 */
const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, default: '', trim: true, maxlength: 500 },
    // An in-app path such as /complaints (never an external URL).
    link: { type: String, default: null },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    // Ids of what the notification is about (complaintId, visitId, listingId); never contact details.
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });
// Old notifications are removed automatically after 180 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export const Notification = mongoose.model('Notification', notificationSchema);
