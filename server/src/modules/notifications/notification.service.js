import mongoose from 'mongoose';
import { notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { describeLocation } from '../locations/location.service.js';
import { AvailabilityNotification } from './notification.model.js';

export const FIRST_DELAY_MS = 2 * 60 * 60 * 1000; // 2 hours after unlock
export const REMINDER_DELAY_MS = 24 * 60 * 60 * 1000; // 1 reminder the next day

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const inList = (values) => mongoose.trusted({ $in: values });

/** Idempotently schedules one post-unlock availability check-in (no SMS). */
export async function schedulePostUnlockCheck({ ownerId, listingId, unlockId, at = new Date() }) {
  const notifyAt = new Date(at.getTime() + FIRST_DELAY_MS);
  const remindAt = new Date(notifyAt.getTime() + REMINDER_DELAY_MS);
  await AvailabilityNotification.updateOne(
    { unlock: unlockId },
    {
      $setOnInsert: {
        owner: ownerId,
        listing: listingId,
        unlock: unlockId,
        type: 'post_unlock_availability',
        notifyAt,
        remindAt,
        status: 'pending',
      },
    },
    { upsert: true },
  );
}

/** Resolves all pending availability check-ins when an owner updates listing availability. */
export async function markListingChecksAnswered(listingId, availability) {
  await AvailabilityNotification.updateMany(
    { listing: listingId, status: 'pending' },
    { $set: { status: 'answered', answeredAvailability: availability, answeredAt: new Date() } },
  );
}

async function formatNotification(n, listingMap, nowMs) {
  const l = listingMap.get(n.listing.toString());
  return {
    id: n._id.toString(),
    listingId: n.listing.toString(),
    listing: l
      ? {
          id: l._id.toString(),
          title: l.title,
          availability: l.availability,
          location: await describeLocation(l.location?.key),
        }
      : null,
    type: n.type,
    status: n.status,
    notifyAt: n.notifyAt,
    remindAt: n.remindAt,
    isReminder: n.status === 'pending' && new Date(n.remindAt).getTime() <= nowMs,
    answeredAvailability: n.answeredAvailability ?? null,
    answeredAt: n.answeredAt ?? null,
  };
}

export async function listOwnerNotifications(user, { now = new Date() } = {}) {
  const rows = await AvailabilityNotification.find({
    owner: user._id,
    notifyAt: mongoose.trusted({ $lte: now }),
  })
    .sort({ notifyAt: -1 })
    .limit(50)
    .lean();

  if (!rows.length) return { items: [], pendingCount: 0 };

  const listings = await Listing.find({ _id: inList(rows.map((r) => r.listing)) })
    .select('title availability location')
    .lean();
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  const nowMs = now.getTime();
  const items = await Promise.all(rows.map((n) => formatNotification(n, listingMap, nowMs)));
  const pendingCount = items.filter((i) => i.status === 'pending').length;
  return { items, pendingCount };
}

export async function answerNotification(user, id, { availability }, req) {
  const _id = oid(id);
  const n = _id && (await AvailabilityNotification.findOne({ _id, owner: user._id }));
  if (!n) throw notFound('Notification not found');

  const now = new Date();
  await Listing.updateOne(
    { _id: n.listing },
    {
      $set: {
        availability,
        availabilityUpdatedAt: now,
        ...(availability === 'available' ? { lastConfirmedAt: now } : {}),
      },
    },
  );
  await markListingChecksAnswered(n.listing, availability);

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.AVAILABILITY_UPDATED,
    targetType: 'listing',
    targetId: n.listing,
    meta: { availability, via: 'availability_notification' },
  });

  const [fresh, listing] = await Promise.all([
    AvailabilityNotification.findById(n._id).lean(),
    Listing.findById(n.listing).select('title availability location').lean(),
  ]);
  const listingMap = listing ? new Map([[listing._id.toString(), listing]]) : new Map();
  return formatNotification(fresh, listingMap, Date.now());
}

export async function dismissNotification(user, id) {
  const _id = oid(id);
  const n = _id && (await AvailabilityNotification.findOne({ _id, owner: user._id }));
  if (!n) throw notFound('Notification not found');
  if (n.status === 'pending') {
    n.status = 'dismissed';
    await n.save();
  }
  const listing = await Listing.findById(n.listing).select('title availability location').lean();
  const listingMap = listing ? new Map([[listing._id.toString(), listing]]) : new Map();
  return formatNotification(n.toObject(), listingMap, Date.now());
}
