import mongoose from 'mongoose';
import {
  AVAILABILITY,
  COMPLAINT_STATUS,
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
import { VisitRequest } from '../visits/visit.model.js';

const inList = (values) => mongoose.trusted({ $in: values });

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
    VerificationRequest.countDocuments({ status: VERIFICATION_STATUS.PENDING }),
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
      pendingVerifications,
      openComplaints,
      pendingVisits,
    },
    recentAudit,
  };
}
