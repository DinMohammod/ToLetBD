import mongoose from 'mongoose';
import {
  COMPLAINT_STATUS,
  LISTING_STATUS,
  ROLES,
  VERIFICATION_LEVEL,
  VERIFICATION_STATUS,
  VERIFICATION_TARGET,
} from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { readPrivateDocument, savePrivateDocument } from '../../lib/storage/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { User } from '../users/user.model.js';
import { Complaint, VerificationRequest } from './trust.model.js';

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const inList = (values) => mongoose.trusted({ $in: values });

async function isSubcategoryVisible(subcategoryKey, categoryKey) {
  const [cat, sub] = await Promise.all([
    Category.findOne({ key: categoryKey, active: true }).select('_id').lean(),
    Subcategory.findOne({ key: subcategoryKey, active: true }).select('_id').lean(),
  ]);
  return Boolean(cat && sub);
}

function formatVerification(v, { listingMap, userMap, includeOwner = false }) {
  const listing = v.listing ? listingMap?.get(v.listing.toString()) : null;
  const owner = includeOwner ? userMap?.get(v.owner.toString()) : null;
  return {
    id: v._id.toString(),
    targetType: v.targetType,
    listingId: v.listing ? v.listing.toString() : null,
    listing: listing
      ? {
          id: listing._id.toString(),
          title: listing.title || 'Untitled listing',
          status: listing.status,
          verificationLevel: listing.verificationLevel || VERIFICATION_LEVEL.NONE,
        }
      : null,
    ...(includeOwner
      ? {
          owner: {
            id: v.owner.toString(),
            name: owner?.name ?? 'Owner',
          },
        }
      : {}),
    requestedLevel: v.requestedLevel,
    note: v.note,
    status: v.status,
    reviewNote: v.reviewNote ?? '',
    reviewedAt: v.reviewedAt ?? null,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  };
}

const roleForReporter = (user) =>
  user.hasRole?.(ROLES.OWNER) ||
  user.hasRole?.(ROLES.AGENT) ||
  user.roles?.includes(ROLES.OWNER) ||
  user.roles?.includes(ROLES.AGENT)
    ? 'owner'
    : 'user';

function formatComplaint(c, { listingMap, userMap, includePeople = false }) {
  const listing = c.listing ? listingMap?.get(c.listing.toString()) : null;
  const reporter = includePeople ? userMap?.get(c.reporter.toString()) : null;
  const owner = includePeople && c.listingOwner ? userMap?.get(c.listingOwner.toString()) : null;
  return {
    id: c._id.toString(),
    listingId: c.listing ? c.listing.toString() : null,
    listing: listing
      ? {
          id: listing._id.toString(),
          title: listing.title || 'Untitled listing',
          status: listing.status,
          availability: listing.availability,
        }
      : null,
    reporterRole: c.reporterRole || 'user',
    ...(includePeople
      ? {
          reporter: {
            id: c.reporter.toString(),
            name: reporter?.name ?? 'User',
          },
          listingOwner: c.listingOwner
            ? {
                id: c.listingOwner.toString(),
                name: owner?.name ?? 'Owner',
              }
            : null,
        }
      : {}),
    reason: c.reason,
    subject: c.subject || '',
    details: c.details,
    // Never a file address: the screenshot is fetched through an endpoint that checks who asks.
    hasAttachment: Boolean(c.attachmentStorageKey || c.attachmentUrl),
    status: c.status,
    resolutionNote: c.resolutionNote ?? '',
    resolvedAt: c.resolvedAt ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

// ---------------------------------------------------------------- verification requests

export async function submitVerification(
  user,
  { targetType, listingId, requestedLevel, note },
  req,
) {
  let listing = null;
  if (targetType === VERIFICATION_TARGET.LISTING) {
    const _id = oid(listingId);
    listing = _id && (await Listing.findOne({ _id, owner: user._id }).lean());
    if (!listing) throw notFound('Listing not found');
  }

  const dupFilter = {
    owner: user._id,
    targetType,
    listing: listing ? listing._id : null,
    status: VERIFICATION_STATUS.PENDING,
  };
  if (await VerificationRequest.exists(dupFilter)) {
    throw conflict('You already have a pending verification request for this target');
  }

  const doc = await VerificationRequest.create({
    owner: user._id,
    targetType,
    listing: listing ? listing._id : null,
    requestedLevel,
    note,
    status: VERIFICATION_STATUS.PENDING,
  });

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VERIFICATION_SUBMITTED,
    targetType: targetType === VERIFICATION_TARGET.LISTING ? 'listing' : 'user',
    targetId: listing ? listing._id : user._id,
    meta: { requestId: doc._id.toString(), requestedLevel },
  });

  return formatVerification(doc.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
  });
}

export async function listOwnerVerifications(user) {
  const [freshUser, rows] = await Promise.all([
    User.findById(user._id).select('verificationLevel verifiedAt').lean(),
    VerificationRequest.find({ owner: user._id }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);

  const listingIds = rows.filter((r) => r.listing).map((r) => r.listing);
  const listings = listingIds.length
    ? await Listing.find({ _id: inList(listingIds) })
        .select('title status verificationLevel')
        .lean()
    : [];
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));

  return {
    accountLevel: freshUser?.verificationLevel || VERIFICATION_LEVEL.NONE,
    accountVerifiedAt: freshUser?.verifiedAt ?? null,
    items: rows.map((v) => formatVerification(v, { listingMap })),
  };
}

export async function listAdminVerifications({ status } = {}) {
  const filter = status ? { status } : {};
  const rows = await VerificationRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  if (!rows.length) return [];

  const listingIds = rows.filter((r) => r.listing).map((r) => r.listing);
  const ownerIds = [...new Set(rows.map((r) => r.owner.toString()))];
  const [listings, owners] = await Promise.all([
    listingIds.length
      ? Listing.find({ _id: inList(listingIds) })
          .select('title status verificationLevel')
          .lean()
      : [],
    User.find({ _id: inList(ownerIds) })
      .select('name')
      .lean(),
  ]);
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  const userMap = new Map(owners.map((u) => [u._id.toString(), u]));

  return rows.map((v) => formatVerification(v, { listingMap, userMap, includeOwner: true }));
}

export async function reviewVerification(id, { action, note }, req) {
  const _id = oid(id);
  const doc = _id && (await VerificationRequest.findById(_id));
  if (!doc) throw notFound('Verification request not found');
  if (doc.status !== VERIFICATION_STATUS.PENDING) {
    throw conflict('This verification request has already been reviewed');
  }

  const now = new Date();
  doc.status = action === 'approve' ? VERIFICATION_STATUS.APPROVED : VERIFICATION_STATUS.REJECTED;
  doc.reviewNote = note ?? '';
  doc.reviewedBy = req.user._id;
  doc.reviewedAt = now;
  await doc.save();

  if (action === 'approve') {
    if (doc.targetType === VERIFICATION_TARGET.OWNER) {
      await User.findByIdAndUpdate(doc.owner, {
        $set: { verificationLevel: doc.requestedLevel, verifiedAt: now },
      });
    } else if (doc.listing) {
      await Listing.findByIdAndUpdate(doc.listing, {
        $set: { verificationLevel: doc.requestedLevel, verifiedAt: now },
      });
    }
  }

  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.VERIFICATION_REVIEWED,
    targetType: doc.targetType === VERIFICATION_TARGET.LISTING ? 'listing' : 'user',
    targetId: doc.listing ?? doc.owner,
    meta: {
      requestId: doc._id.toString(),
      decision: doc.status,
      level: doc.requestedLevel,
    },
  });

  const [listing, owner] = await Promise.all([
    doc.listing
      ? Listing.findById(doc.listing).select('title status verificationLevel').lean()
      : null,
    User.findById(doc.owner).select('name').lean(),
  ]);
  return formatVerification(doc.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
    userMap: owner ? new Map([[owner._id.toString(), owner]]) : new Map(),
    includeOwner: true,
  });
}

// ---------------------------------------------------------------- complaints

export async function fileComplaint(user, listingId, { reason, details }, req) {
  const _id = oid(listingId);
  const listing = _id && (await Listing.findOne({ _id, status: LISTING_STATUS.PUBLISHED }).lean());
  if (!listing || !(await isSubcategoryVisible(listing.subcategoryKey, listing.categoryKey))) {
    throw notFound('Listing not found');
  }
  if (listing.owner.equals(user._id)) {
    throw badRequest('You cannot report your own listing');
  }
  const existing = await Complaint.exists({
    listing: listing._id,
    reporter: user._id,
    status: inList([COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.INVESTIGATING]),
  });
  if (existing) {
    throw conflict('You already have an open report for this listing');
  }

  const reporterRole = roleForReporter(user);
  const doc = await Complaint.create({
    listing: listing._id,
    listingOwner: listing.owner,
    reporter: user._id,
    reporterRole,
    reason,
    details,
    status: COMPLAINT_STATUS.OPEN,
  });

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.COMPLAINT_FILED,
    targetType: 'listing',
    targetId: listing._id,
    meta: { complaintId: doc._id.toString(), reason, reporterRole },
  });

  return formatComplaint(doc.toObject(), {
    listingMap: new Map([[listing._id.toString(), listing]]),
  });
}

export async function fileGeneralComplaint(
  user,
  { reason, subject, details, listingId },
  fileBuffer,
  req,
) {
  let listing = null;
  if (listingId) {
    const _id = oid(listingId);
    listing = _id && (await Listing.findById(_id).select('title status availability owner').lean());
    if (!listing) throw notFound('Listing not found');
  }

  // Encrypted in private storage, like NID photos: screenshots often show numbers or receipts.
  const attachmentKey = fileBuffer ? await savePrivateDocument(fileBuffer) : null;
  const reporterRole = roleForReporter(user);

  const doc = await Complaint.create({
    listing: listing ? listing._id : null,
    listingOwner: listing ? listing.owner : null,
    reporter: user._id,
    reporterRole,
    reason,
    subject,
    details,
    attachmentUrl: null,
    attachmentStorageKey: attachmentKey,
    status: COMPLAINT_STATUS.OPEN,
  });

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.COMPLAINT_FILED,
    targetType: listing ? 'listing' : 'complaint',
    targetId: listing ? listing._id : doc._id,
    meta: { complaintId: doc._id.toString(), reason, reporterRole },
  });

  return formatComplaint(doc.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
  });
}

/**
 * The decrypted screenshot of one complaint, or 404. reporterId limits it to that user's own
 * complaint (anyone else gets the same 404, so it doesn't reveal the complaint exists). Screenshots
 * from before private storage (a public attachmentUrl) are no longer served.
 */
export async function loadComplaintAttachment(id, { reporterId } = {}) {
  const _id = oid(id);
  const c =
    _id &&
    (await Complaint.findOne({ _id, ...(reporterId ? { reporter: reporterId } : {}) })
      .select('+attachmentStorageKey attachmentUrl reporter listing')
      .lean());
  if (!c || !c.attachmentStorageKey) throw notFound('No attachment');
  if (c.attachmentUrl) throw notFound('This attachment is no longer available');
  const bytes = await readPrivateDocument(c.attachmentStorageKey);
  if (!bytes) throw notFound('This attachment is no longer available');
  return { bytes, complaint: c };
}

export async function listMyComplaints(user) {
  const rows = await Complaint.find({ reporter: user._id })
    .select('+attachmentStorageKey')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  if (!rows.length) return [];
  const listingIds = rows.filter((r) => r.listing).map((r) => r.listing);
  const listings = listingIds.length
    ? await Listing.find({ _id: inList(listingIds) })
        .select('title status availability')
        .lean()
    : [];
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  return rows.map((c) => formatComplaint(c, { listingMap }));
}

export async function listAdminComplaints({ status, reason, reporterRole } = {}) {
  const filter = {};
  if (status) filter.status = status;
  if (reason) filter.reason = reason;
  if (reporterRole) filter.reporterRole = reporterRole;
  const rows = await Complaint.find(filter)
    .select('+attachmentStorageKey')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  if (!rows.length) return [];

  const listingIds = rows.filter((r) => r.listing).map((r) => r.listing);
  const userIds = [
    ...new Set(
      rows.flatMap((r) => [r.reporter?.toString(), r.listingOwner?.toString()].filter(Boolean)),
    ),
  ];
  const [listings, users] = await Promise.all([
    listingIds.length
      ? Listing.find({ _id: inList(listingIds) })
          .select('title status availability')
          .lean()
      : [],
    userIds.length
      ? User.find({ _id: inList(userIds) })
          .select('name')
          .lean()
      : [],
  ]);
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return rows.map((c) => formatComplaint(c, { listingMap, userMap, includePeople: true }));
}

export async function updateComplaint(id, { status, resolutionNote, archiveListing }, req) {
  const _id = oid(id);
  const doc = _id && (await Complaint.findById(_id));
  if (!doc) throw notFound('Complaint not found');

  doc.status = status;
  doc.resolutionNote = resolutionNote;
  doc.resolvedBy = req.user._id;
  doc.resolvedAt = new Date();
  await doc.save();

  if (archiveListing && doc.listing) {
    await Listing.findByIdAndUpdate(doc.listing, { $set: { status: LISTING_STATUS.ARCHIVED } });
  }

  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.COMPLAINT_UPDATED,
    targetType: doc.listing ? 'listing' : 'complaint',
    targetId: doc.listing ?? doc._id,
    meta: {
      complaintId: doc._id.toString(),
      status,
      archiveListing: Boolean(archiveListing && doc.listing),
    },
  });

  const userIds = [doc.reporter, doc.listingOwner].filter(Boolean);
  const [listing, users] = await Promise.all([
    doc.listing ? Listing.findById(doc.listing).select('title status availability').lean() : null,
    User.find({ _id: inList(userIds) })
      .select('name')
      .lean(),
  ]);
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  return formatComplaint(doc.toObject(), {
    listingMap: listing ? new Map([[listing._id.toString(), listing]]) : new Map(),
    userMap,
    includePeople: true,
  });
}
