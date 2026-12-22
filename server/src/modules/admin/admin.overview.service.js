import mongoose from 'mongoose';
import {
  AVAILABILITY,
  COMPLAINT_STATUS,
  DOC_VERIFICATION_STATUS,
  LISTING_STATUS,
  PAYMENT_STATUS,
  ROLES,
  USER_STATUS,
  VERIFICATION_STATUS,
  VISIT_STATUS,
} from '@pp/shared';
import { AuditLog } from '../audit/audit.model.js';
import { Listing } from '../listings/listing.model.js';
import { Payment, Unlock } from '../payments/payment.model.js';
import { Complaint, VerificationRequest } from '../trust/trust.model.js';
import { User } from '../users/user.model.js';
import { OwnerVerification } from '../verification/ownerVerification.model.js';
import { VisitRequest } from '../visits/visit.model.js';

const inList = (values) => mongoose.trusted({ $in: values });

/** Owner document checks (NID + selfie, ownership proof) with a part waiting for an admin. */
const PENDING_DOCUMENTS = {
  $or: [
    { 'identity.status': DOC_VERIFICATION_STATUS.PENDING },
    { 'ownership.status': DOC_VERIFICATION_STATUS.PENDING },
  ],
};
/** Older note-based verification requests (e.g. a site visit for one listing) waiting for an admin. */
const PENDING_REQUESTS = { status: VERIFICATION_STATUS.PENDING };

/**
 * Pending verifications, counted the way the /admin/verifications page lists them:
 * - documents: one per owner (one OwnerVerification record each), even when both the ID and the
 *   ownership proof are waiting, matching the one card per owner in the Pending tab;
 * - requests: one per older note-based request, matching the "Other verification requests" list.
 * The total is the number of items an admin has to act on. owners is the number of different
 * owners behind them (someone with both a document review and a request counts once there).
 */
async function countPendingVerifications() {
  const [documentOwners, requestOwners] = await Promise.all([
    OwnerVerification.distinct('owner', PENDING_DOCUMENTS),
    VerificationRequest.find(PENDING_REQUESTS).select('owner').lean(),
  ]);
  const owners = new Set([
    ...documentOwners.map(String),
    ...requestOwners.map((r) => String(r.owner)),
  ]);
  return {
    total: documentOwners.length + requestOwners.length,
    documents: documentOwners.length,
    requests: requestOwners.length,
    owners: owners.size,
  };
}

export async function attachActorNames(auditRows) {
  const ids = [...new Set(auditRows.filter((r) => r.actorId).map((r) => r.actorId.toString()))];
  const users = ids.length
    ? await User.find({ _id: inList(ids) })
        .select('name')
        .lean()
    : [];
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.name]));
  return auditRows.map((r) => ({
    ...r,
    actorName: r.actorId ? (nameMap.get(r.actorId.toString()) ?? 'Unknown') : 'System',
  }));
}

export async function getAdminOverview() {
  const [
    totalUsers,
    owners,
    agents,
    admins,
    suspendedUsers,
    totalListings,
    publishedListings,
    pendingReviewListings,
    availableListings,
    rentedListings,
    archivedListings,
    revenueRows,
    totalUnlocks,
    pendingVerifications,
    openComplaints,
    pendingVisits,
    recentAuditRows,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ roles: ROLES.OWNER }),
    User.countDocuments({ roles: ROLES.AGENT }),
    User.countDocuments({ roles: ROLES.ADMIN }),
    User.countDocuments({ status: USER_STATUS.SUSPENDED }),
    Listing.countDocuments(),
    Listing.countDocuments({ status: LISTING_STATUS.PUBLISHED }),
    Listing.countDocuments({ status: LISTING_STATUS.PENDING_REVIEW }),
    Listing.countDocuments({
      status: LISTING_STATUS.PUBLISHED,
      availability: AVAILABILITY.AVAILABLE,
    }),
    Listing.countDocuments({ status: LISTING_STATUS.PUBLISHED, availability: AVAILABILITY.RENTED }),
    Listing.countDocuments({ status: LISTING_STATUS.ARCHIVED }),
    Payment.aggregate([
      { $match: { status: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, count: { $sum: 1 }, totalBdt: { $sum: '$amountBdt' } } },
    ]),
    Unlock.countDocuments(),
    countPendingVerifications(),
    Complaint.countDocuments({
      status: inList([COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.INVESTIGATING]),
    }),
    VisitRequest.countDocuments({ status: VISIT_STATUS.PENDING }),
    AuditLog.find().sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const paid = revenueRows[0] ?? { count: 0, totalBdt: 0 };
  const recentAudit = await attachActorNames(recentAuditRows);

  return {
    users: {
      total: totalUsers,
      owners,
      agents,
      admins,
      suspended: suspendedUsers,
    },
    listings: {
      total: totalListings,
      published: publishedListings,
      pendingReview: pendingReviewListings,
      available: availableListings,
      rented: rentedListings,
      archived: archivedListings,
    },
    revenue: {
      paidPayments: paid.count,
      totalRevenueBdt: paid.totalBdt,
      totalUnlocks,
    },
    moderation: {
      pendingVerifications: pendingVerifications.total,
      pendingVerificationBreakdown: {
        documents: pendingVerifications.documents,
        requests: pendingVerifications.requests,
        owners: pendingVerifications.owners,
      },
      openComplaints,
      pendingVisits,
    },
    recentAudit,
  };
}
