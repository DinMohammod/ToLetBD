import mongoose from 'mongoose';
import { VISIT_STATUS, VISIT_STATUS_VALUES, VISIT_TIME_SLOT_VALUES } from '@pp/shared';

/** Free visit request sent by a signed-in renter to a listing's owner. */
const visitRequestSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    renter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    preferredDate: { type: String, required: true },
    timeSlot: { type: String, enum: VISIT_TIME_SLOT_VALUES, required: true },
    note: { type: String, default: '' },
    status: { type: String, enum: VISIT_STATUS_VALUES, default: VISIT_STATUS.PENDING },
    ownerResponse: { type: String, default: '' },
    respondedAt: Date,
  },
  { timestamps: true },
);

visitRequestSchema.index({ renter: 1, createdAt: -1 });
visitRequestSchema.index({ owner: 1, status: 1, createdAt: -1 });
visitRequestSchema.index({ listing: 1, renter: 1, status: 1 });

export const VisitRequest = mongoose.model('VisitRequest', visitRequestSchema);
