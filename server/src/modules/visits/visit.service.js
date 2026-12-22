import mongoose from 'mongoose';
import { AVAILABILITY, LISTING_STATUS, VISIT_STATUS, VISIT_TIME_SLOT_LABELS } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { describeLocation } from '../locations/location.service.js';
import { User } from '../users/user.model.js';
import { VisitRequest } from './visit.model.js';
import { createNotification } from '../notifications/inbox.service.js';

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const inList = (values) => mongoose.trusted({ $in: values });

async function isSubcategoryVisible(subcategoryKey, categoryKey) {
  const [cat, sub] = await Promise.all([
    Category.findOne({ key: categoryKey, active: true }).select('_id').lean(),
    Subcategory.findOne({ key: subcategoryKey, active: true }).select('_id').lean(),
  ]);
  return Boolean(cat && sub);
}

async function formatVisit(v, { listingMap, userMap, includeRenter = false }) {
  const l = listingMap?.get(v.listing.toString());
  const renter = includeRenter ? userMap?.get(v.renter.toString()) : null;
  return {
    id: v._id.toString(),
    listingId: v.listing.toString(),
    listing: l
      ? {
          id: l._id.toString(),
          title: l.title,
          rent: l.rent,
          availability: l.availability,
          location: await describeLocation(l.location?.key),
        }
      : null,
    ...(includeRenter
      ? {
          renter: {
            id: v.renter.toString(),
            name: renter?.name ?? 'Renter',
          },
        }
      : {}),
    preferredDate: v.preferredDate,
    timeSlot: v.timeSlot,
    note: v.note ?? '',
    status: v.status,
    ownerResponse: v.ownerResponse ?? '',
    respondedAt: v.respondedAt ?? null,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  };
}

export async function requestVisit(user, listingId, { preferredDate, timeSlot, note }, req) {
  const _id = oid(listingId);
  const listing = _id && (await Listing.findOne({ _id, status: LISTING_STATUS.PUBLISHED }).lean());
  if (!listing || !(await isSubcategoryVisible(listing.subcategoryKey, listing.categoryKey))) {
    throw notFound('Listing not found');
  }
  if (listing.owner.equals(user._id)) {
    throw badRequest('You cannot request a visit on your own listing');
  }
  if (listing.availability === AVAILABILITY.RENTED) {
    throw badRequest('This property is already rented');
  }
  const active = await VisitRequest.exists({
    listing: listing._id,
    renter: user._id,
    status: inList([VISIT_STATUS.PENDING, VISIT_STATUS.APPROVED]),
  });
  if (active) {
    throw conflict('You already have an active visit request for this property');
  }

  const doc = await VisitRequest.create({
    listing: listing._id,
    owner: listing.owner,
    renter: user._id,
    preferredDate,
    timeSlot,
    note: note ?? '',
    status: VISIT_STATUS.PENDING,
  });

  const slot = VISIT_TIME_SLOT_LABELS[timeSlot]?.en ?? timeSlot;
  await createNotification({
    recipient: listing.owner,
    type: 'visit_request',
    title: 'New visit request',
    message: `${user.name || 'A seeker'} would like to visit "${listing.title}" on ${preferredDate}, ${slot}.`,
    link: '/owner/visits',
    metadata: { visitId: doc._id.toString(), listingId: listing._id.toString() },
  });

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VISIT_REQUESTED,
    targetType: 'visit',
    targetId: doc._id,
    meta: { listingId: listing._id.toString(), preferredDate, timeSlot },
  });

  return formatVisit(doc.toObject(), {
    listingMap: new Map([[listing._id.toString(), listing]]),
  });
}

export async function listMyVisits(user) {
  const rows = await VisitRequest.find({ renter: user._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  if (!rows.length) return [];
  const listings = await Listing.find({ _id: inList(rows.map((r) => r.listing)) })
    .select('title rent availability location')
    .lean();
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  return Promise.all(rows.map((v) => formatVisit(v, { listingMap })));
}

export async function cancelMyVisit(user, visitId, req) {
  const _id = oid(visitId);
  const v = _id && (await VisitRequest.findOne({ _id, renter: user._id }));
  if (!v) throw notFound('Visit request not found');
  if (v.status !== VISIT_STATUS.PENDING && v.status !== VISIT_STATUS.APPROVED) {
    throw conflict('This visit request can no longer be cancelled');
  }
  v.status = VISIT_STATUS.CANCELLED;
  v.respondedAt = new Date();
  await v.save();
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VISIT_UPDATED,
    targetType: 'visit',
    targetId: v._id,
    meta: { status: VISIT_STATUS.CANCELLED },
  });
  const listing = await Listing.findById(v.listing)
    .select('title rent availability location')
    .lean();
  return formatVisit(v.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
  });
}

export async function listOwnerVisits(user, { status } = {}) {
  const filter = { owner: user._id };
  if (status) filter.status = status;
  const rows = await VisitRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  if (!rows.length) return [];
  const [listings, renters] = await Promise.all([
    Listing.find({ _id: inList(rows.map((r) => r.listing)) })
      .select('title rent availability location')
      .lean(),
    User.find({ _id: inList(rows.map((r) => r.renter)) })
      .select('name')
      .lean(),
  ]);
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  const userMap = new Map(renters.map((u) => [u._id.toString(), u]));
  return Promise.all(rows.map((v) => formatVisit(v, { listingMap, userMap, includeRenter: true })));
}

/** What the seeker is told when the owner answers their visit request. */
const VISIT_NOTICE = {
  [VISIT_STATUS.APPROVED]: {
    title: 'Visit request accepted',
    text: (property, date) => `The owner accepted your visit to ${property} on ${date}.`,
  },
  [VISIT_STATUS.DECLINED]: {
    title: 'Visit request declined',
    text: (property) => `The owner declined your visit request for ${property}.`,
  },
  [VISIT_STATUS.COMPLETED]: {
    title: 'Visit marked completed',
    text: (property) => `The owner marked your visit to ${property} as completed.`,
  },
};

export async function respondToVisit(user, visitId, { action, responseNote }, req) {
  const _id = oid(visitId);
  const v = _id && (await VisitRequest.findOne({ _id, owner: user._id }));
  if (!v) throw notFound('Visit request not found');

  if (action === 'approve' || action === 'decline') {
    if (v.status !== VISIT_STATUS.PENDING) {
      throw conflict('This visit request is no longer waiting for a response');
    }
    v.status = action === 'approve' ? VISIT_STATUS.APPROVED : VISIT_STATUS.DECLINED;
  } else if (action === 'complete') {
    if (v.status !== VISIT_STATUS.APPROVED) {
      throw conflict('Only approved visits can be marked completed');
    }
    v.status = VISIT_STATUS.COMPLETED;
  }
  if (responseNote) v.ownerResponse = responseNote;
  v.respondedAt = new Date();
  await v.save();

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VISIT_UPDATED,
    targetType: 'visit',
    targetId: v._id,
    meta: { status: v.status },
  });

  const [listing, renter] = await Promise.all([
    Listing.findById(v.listing).select('title rent availability location').lean(),
    User.findById(v.renter).select('name').lean(),
  ]);

  const outcome = VISIT_NOTICE[v.status];
  if (outcome) {
    const property = listing?.title ? `"${listing.title}"` : 'the property';
    await createNotification({
      recipient: v.renter,
      type: 'visit_update',
      title: outcome.title,
      message: `${outcome.text(property, v.preferredDate)}${responseNote ? ` Owner's note: ${responseNote}` : ''}`,
      link: '/dashboard#visits',
      metadata: { visitId: v._id.toString(), listingId: v.listing.toString(), status: v.status },
    });
  }
  return formatVisit(v.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
    userMap: renter ? new Map([[renter._id.toString(), renter]]) : new Map(),
    includeRenter: true,
  });
}
