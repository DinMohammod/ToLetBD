import mongoose from 'mongoose';
import { VISIT_STATUS } from '@pp/shared';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { Unlock } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';
import { VisitRequest } from '../visits/visit.model.js';
import { Review } from './review.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);

/** Reviews show only the reviewer's first name: no contact details, no full name. */
const firstName = (name) =>
  String(name || 'Renter')
    .trim()
    .split(/\s+/)[0];

function view(r, userMap) {
  return {
    id: r._id.toString(),
    rating: r.rating,
    comment: r.comment,
    tags: r.tags,
    reviewer: firstName(userMap.get(r.user.toString())?.name),
    createdAt: r.createdAt,
  };
}

async function findListing(listingId) {
  const _id = oid(listingId);
  const l = _id && (await Listing.findById(_id).select('owner status').lean());
  if (!l) throw notFound('Listing not found');
  return l;
}

/** A renter may review a listing they unlocked, or one they had an approved or completed visit to. */
async function isEligible(user, listing) {
  if (listing.owner.equals(user._id)) return false;
  const [unlocked, visited] = await Promise.all([
    Unlock.exists({ user: user._id, listing: listing._id }),
    VisitRequest.exists({
      renter: user._id,
      listing: listing._id,
      status: inList([VISIT_STATUS.APPROVED, VISIT_STATUS.COMPLETED]),
    }),
  ]);
  return Boolean(unlocked || visited);
}

export async function listForListing(listingId, user) {
  const listing = await findListing(listingId);
  const [stats] = await Review.aggregate([
    { $match: { listing: listing._id } },
    { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  const rows = await Review.find({ listing: listing._id }).sort({ createdAt: -1 }).limit(50).lean();
  const users = await User.find({ _id: inList(rows.map((r) => r.user)) })
    .select('name')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  let viewer = null;
  if (user) {
    const mine =
      rows.find((r) => r.user.equals(user._id)) ??
      (await Review.findOne({ listing: listing._id, user: user._id }).lean());
    viewer = {
      canReview: !mine && (await isEligible(user, listing)),
      myReviewId: mine ? mine._id.toString() : null,
      isOwner: listing.owner.equals(user._id),
    };
  }
  return {
    average: stats ? Math.round(stats.average * 10) / 10 : null,
    count: stats?.count ?? 0,
    items: rows.map((r) => view(r, userMap)),
    viewer,
  };
}

export async function createReview(user, listingId, { rating, comment, tags }, req) {
  const listing = await findListing(listingId);
  if (listing.owner.equals(user._id)) throw forbidden('You cannot review your own property');
  if (!(await isEligible(user, listing))) {
    throw forbidden('You can review a property after you unlock it or visit it.');
  }
  let review;
  try {
    review = await Review.create({
      listing: listing._id,
      owner: listing.owner,
      user: user._id,
      rating,
      comment,
      tags,
    });
  } catch (err) {
    if (err?.code === 11000) throw conflict('You have already reviewed this property');
    throw err;
  }
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.REVIEW_CREATED,
    targetType: 'listing',
    targetId: listing._id,
    meta: { rating },
  });
  return view(review.toObject(), new Map([[user._id.toString(), user]]));
}

export async function deleteMyReview(user, listingId, req) {
  const listing = await findListing(listingId);
  const r = await Review.findOneAndDelete({ listing: listing._id, user: user._id });
  if (!r) throw notFound('Review not found');
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.REVIEW_DELETED,
    targetType: 'listing',
    targetId: listing._id,
  });
}
