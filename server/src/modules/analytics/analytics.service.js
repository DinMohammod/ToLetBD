import { AVAILABILITY, LISTING_STATUS, VISIT_STATUS } from '@pp/shared';
import { Bookmark } from '../bookmarks/bookmark.model.js';
import { Listing } from '../listings/listing.model.js';
import { Unlock } from '../payments/payment.model.js';
import { VisitRequest } from '../visits/visit.model.js';

export async function getOwnerAnalytics(user) {
  const listings = await Listing.find({ owner: user._id })
    .select(
      'title status availability rent subcategoryKey viewCount verificationLevel publishedAt updatedAt',
    )
    .sort({ updatedAt: -1 })
    .lean();

  if (!listings.length) {
    return {
      summary: {
        totalListings: 0,
        publishedListings: 0,
        availableListings: 0,
        rentedListings: 0,
        pendingReviewListings: 0,
        draftListings: 0,
        rejectedListings: 0,
        archivedListings: 0,
        totalViews: 0,
        totalUnlocks: 0,
        totalVisits: 0,
        pendingVisits: 0,
        totalSaves: 0,
      },
      listings: [],
    };
  }

  const listingIds = listings.map((l) => l._id);

  const [unlockRows, visitRows, saveRows] = await Promise.all([
    Unlock.aggregate([
      { $match: { listing: { $in: listingIds } } },
      { $group: { _id: '$listing', count: { $sum: 1 } } },
    ]),
    VisitRequest.aggregate([
      { $match: { listing: { $in: listingIds } } },
      {
        $group: {
          _id: '$listing',
          total: { $sum: 1 },
          pending: { $sum: { $cond: [{ $eq: ['$status', VISIT_STATUS.PENDING] }, 1, 0] } },
        },
      },
    ]),
    Bookmark.aggregate([
      { $match: { listing: { $in: listingIds } } },
      { $group: { _id: '$listing', count: { $sum: 1 } } },
    ]),
  ]);

  const unlockMap = new Map(unlockRows.map((r) => [r._id.toString(), r.count]));
  const visitMap = new Map(
    visitRows.map((r) => [r._id.toString(), { total: r.total, pending: r.pending }]),
  );
  const saveMap = new Map(saveRows.map((r) => [r._id.toString(), r.count]));

  const summary = {
    totalListings: listings.length,
    publishedListings: 0,
    availableListings: 0,
    rentedListings: 0,
    pendingReviewListings: 0,
    draftListings: 0,
    rejectedListings: 0,
    archivedListings: 0,
    totalViews: 0,
    totalUnlocks: 0,
    totalVisits: 0,
    pendingVisits: 0,
    totalSaves: 0,
  };

  const items = listings.map((l) => {
    const id = l._id.toString();
    const views = l.viewCount || 0;
    const unlocks = unlockMap.get(id) || 0;
    const visits = visitMap.get(id) || { total: 0, pending: 0 };
    const saves = saveMap.get(id) || 0;

    if (l.status === LISTING_STATUS.PUBLISHED) summary.publishedListings += 1;
    // Counted from this owner's own listings only (the query above filters by owner).
    if (l.status === LISTING_STATUS.PENDING) summary.pendingReviewListings += 1;
    if (l.status === LISTING_STATUS.DRAFT) summary.draftListings += 1;
    if (l.status === LISTING_STATUS.REJECTED) summary.rejectedListings += 1;
    if (l.status === LISTING_STATUS.ARCHIVED) summary.archivedListings += 1;
    if (l.availability === AVAILABILITY.AVAILABLE) summary.availableListings += 1;
    if (l.availability === AVAILABILITY.RENTED) summary.rentedListings += 1;
    summary.totalViews += views;
    summary.totalUnlocks += unlocks;
    summary.totalVisits += visits.total;
    summary.pendingVisits += visits.pending;
    summary.totalSaves += saves;

    return {
      id,
      title: l.title || 'Untitled listing',
      status: l.status,
      availability: l.availability,
      rent: l.rent ?? null,
      subcategoryKey: l.subcategoryKey,
      verificationLevel: l.verificationLevel || 'none',
      verified: Boolean(l.verificationLevel && l.verificationLevel !== 'none'),
      publishedAt: l.publishedAt ?? null,
      updatedAt: l.updatedAt,
      views,
      unlocks,
      visits: visits.total,
      pendingVisits: visits.pending,
      saves,
    };
  });

  return { summary, listings: items };
}
