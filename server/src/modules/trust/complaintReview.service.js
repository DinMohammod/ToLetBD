import mongoose from 'mongoose';
import { COMPLAINT_STATUS_LABELS, COMPLAINT_STATUS as CS, LISTING_STATUS } from '@pp/shared';
import { conflict, notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { User } from '../users/user.model.js';
import { Complaint, UserWarning } from './trust.model.js';
import { loadComplaintAttachment } from './trust.service.js';
import { createNotification } from '../notifications/inbox.service.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const idOf = (v) => (v ? v.toString() : null);

/** Builds the search part of the filter: complaint or listing id, text, reporter name/phone, listing title. */
async function searchFilter(q) {
  if (!q) return null;
  const exactId = /^[a-f0-9]{24}$/i.test(q) ? oid(q.toLowerCase()) : null;
  if (exactId) return [{ _id: exactId }, { listing: exactId }];
  const rx = new RegExp(escapeRegex(q), 'i');
  const digits = q.replace(/\D/g, '');
  const [users, listings] = await Promise.all([
    User.find(
      digits.length >= 4
        ? { $or: mongoose.trusted([{ name: rx }, { phone: new RegExp(escapeRegex(digits)) }]) }
        : { name: rx },
    )
      .select('_id')
      .limit(200)
      .lean(),
    Listing.find({ title: rx }).select('_id').limit(200).lean(),
  ]);
  return [
    { subject: rx },
    { details: rx },
    ...(users.length ? [{ reporter: inList(users.map((u) => u._id)) }] : []),
    ...(listings.length ? [{ listing: inList(listings.map((l) => l._id)) }] : []),
  ];
}

async function peopleAndListings(rows) {
  const listingIds = [...new Set(rows.map((r) => idOf(r.listing)).filter(Boolean))];
  const userIds = [
    ...new Set(rows.flatMap((r) => [idOf(r.reporter), idOf(r.listingOwner)]).filter(Boolean)),
  ];
  const [listings, users] = await Promise.all([
    listingIds.length
      ? Listing.find({ _id: inList(listingIds) })
          .select('title status availability')
          .lean()
      : [],
    userIds.length
      ? User.find({ _id: inList(userIds) })
          .select('name phone email roles status')
          .lean()
      : [],
  ]);
  return {
    listings: new Map(listings.map((l) => [l._id.toString(), l])),
    users: new Map(users.map((u) => [u._id.toString(), u])),
  };
}

const personView = (u, id) =>
  id
    ? {
        id,
        name: u?.name ?? 'Deleted user',
        phone: u?.phone ?? null,
        email: u?.email ?? null,
        roles: u?.roles ?? [],
        status: u?.status ?? null,
      }
    : null;

function rowView(c, { listings, users }) {
  const l = c.listing ? listings.get(c.listing.toString()) : null;
  return {
    id: c._id.toString(),
    reason: c.reason,
    subject: c.subject || '',
    status: c.status,
    reporterRole: c.reporterRole || 'user',
    reporter: personView(users.get(idOf(c.reporter)), idOf(c.reporter)),
    listingOwner: personView(users.get(idOf(c.listingOwner)), idOf(c.listingOwner)),
    listing: c.listing
      ? {
          id: c.listing.toString(),
          title: l?.title || 'Deleted listing',
          status: l?.status ?? null,
          availability: l?.availability ?? null,
        }
      : null,
    hasAttachment: Boolean(c.attachmentStorageKey || c.attachmentUrl),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export async function getComplaintStats() {
  const rows = await Complaint.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  return {
    total: rows.reduce((s, r) => s + r.n, 0),
    open: by[CS.OPEN] ?? 0,
    investigating: by[CS.INVESTIGATING] ?? 0,
    resolved: by[CS.RESOLVED] ?? 0,
    dismissed: by[CS.DISMISSED] ?? 0,
  };
}

export async function listForReview({ status, reason, reporterRole, q, page, limit }) {
  const filter = {};
  if (status) filter.status = status;
  if (reason) filter.reason = reason;
  if (reporterRole) filter.reporterRole = reporterRole;
  const or = await searchFilter(q);
  if (or) filter.$or = mongoose.trusted(or);

  const [rows, total, stats] = await Promise.all([
    Complaint.find(filter)
      .select('+attachmentStorageKey')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Complaint.countDocuments(filter),
    getComplaintStats(),
  ]);
  const maps = await peopleAndListings(rows);
  return { items: rows.map((c) => rowView(c, maps)), total, page, limit, stats };
}

export async function getForReview(id) {
  const _id = oid(id);
  const c = _id && (await Complaint.findById(_id).select('+attachmentStorageKey').lean());
  if (!c) throw notFound('Complaint not found');
  const maps = await peopleAndListings([c]);
  const adminIds = [
    ...new Set(
      [...c.internalNotes, ...c.actions].map((n) => idOf(n.by)).concat(idOf(c.resolvedBy)),
    ),
  ].filter(Boolean);
  const [admins, filedByReporter, againstOwner, ownerWarnings] = await Promise.all([
    adminIds.length
      ? User.find({ _id: inList(adminIds) })
          .select('name')
          .lean()
      : [],
    Complaint.countDocuments({ reporter: c.reporter }),
    c.listingOwner ? Complaint.countDocuments({ listingOwner: c.listingOwner }) : 0,
    c.listingOwner ? UserWarning.countDocuments({ user: c.listingOwner }) : 0,
  ]);
  const adminName = (by) => admins.find((a) => a._id.equals(by))?.name ?? 'Admin';
  const row = rowView(c, maps);
  return {
    ...row,
    details: c.details,
    resolutionNote: c.resolutionNote || '',
    resolvedAt: c.resolvedAt ?? null,
    resolvedBy: c.resolvedBy ? adminName(c.resolvedBy) : null,
    reporter: row.reporter && { ...row.reporter, complaintsFiled: filedByReporter },
    listingOwner: row.listingOwner && {
      ...row.listingOwner,
      complaintsAgainst: againstOwner,
      warnings: ownerWarnings,
    },
    internalNotes: c.internalNotes.map((n) => ({ text: n.text, by: adminName(n.by), at: n.at })),
    actions: c.actions.map((a) => ({ type: a.type, note: a.note, by: adminName(a.by), at: a.at })),
  };
}

/**
 * One admin decision: a status change plus any of a note to the reporter, an internal note, and one
 * action on what the complaint is about. Each part is audit-logged.
 */
export async function reviewComplaint(
  id,
  { status, resolutionNote, internalNote, action, warningReason },
  req,
) {
  const _id = oid(id);
  const c = _id && (await Complaint.findById(_id));
  if (!c) throw notFound('Complaint not found');
  const now = new Date();
  const admin = req.user._id;

  if (action === 'hide_listing') {
    if (!c.listing) throw conflict('This complaint is not about a listing');
    const res = await Listing.updateOne(
      { _id: c.listing, status: mongoose.trusted({ $ne: LISTING_STATUS.ARCHIVED }) },
      { $set: { status: LISTING_STATUS.ARCHIVED } },
    );
    if (!res.matchedCount) throw conflict('This listing is already hidden');
  }
  if (action === 'warn_owner') {
    if (!c.listingOwner) throw conflict('This complaint has no listing owner to warn');
    await UserWarning.create({
      user: c.listingOwner,
      complaint: c._id,
      reason: warningReason,
      by: admin,
    });
    await audit(req, {
      actorId: admin,
      action: AUDIT_ACTIONS.USER_WARNED,
      targetType: 'user',
      targetId: c.listingOwner,
      meta: { complaintId: c._id.toString() },
    });
  }

  const before = c.status;
  const noteBefore = c.resolutionNote ?? '';
  c.status = status;
  if (resolutionNote !== undefined) c.resolutionNote = resolutionNote;
  if (status === CS.RESOLVED || status === CS.DISMISSED) {
    if (before !== status) {
      c.resolvedAt = now;
      c.resolvedBy = admin;
    }
  } else {
    c.resolvedAt = null;
    c.resolvedBy = null;
  }
  if (internalNote) c.internalNotes.push({ text: internalNote, by: admin, at: now });
  if (action) {
    c.actions.push({
      type: action,
      note: action === 'warn_owner' ? warningReason : '',
      by: admin,
      at: now,
    });
  }
  await c.save();

  // Tell the reporter when something they can see changed: the status or the note to them.
  // Internal notes and actions on the listing/owner stay admin-only.
  const noteChanged = (c.resolutionNote ?? '') !== noteBefore && Boolean(c.resolutionNote);
  if (before !== status || noteChanged) {
    const label = COMPLAINT_STATUS_LABELS[status] ?? status;
    const about = c.subject ? `"${c.subject}"` : 'your complaint';
    await createNotification({
      recipient: c.reporter,
      type: 'complaint_update',
      title: before !== status ? `Complaint ${label.toLowerCase()}` : 'New reply on your complaint',
      message: noteChanged
        ? `Update on ${about}: ${c.resolutionNote}`
        : `The status of ${about} is now ${label}.`,
      link: '/complaints',
      metadata: { complaintId: c._id.toString(), status },
    });
  }

  await audit(req, {
    actorId: admin,
    action: action ? AUDIT_ACTIONS.COMPLAINT_ACTION_TAKEN : AUDIT_ACTIONS.COMPLAINT_UPDATED,
    targetType: c.listing ? 'listing' : 'complaint',
    targetId: c.listing ?? c._id,
    meta: {
      complaintId: c._id.toString(),
      from: before,
      to: status,
      ...(action ? { action } : {}),
      noted: Boolean(internalNote),
    },
  });
  return getForReview(c._id);
}

/** Admin view of a complaint screenshot. Every view is recorded in the audit log. */
export async function getAttachmentForAdmin(id, req) {
  const { bytes, complaint } = await loadComplaintAttachment(id);
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.COMPLAINT_ATTACHMENT_VIEWED,
    targetType: 'complaint',
    targetId: complaint._id,
    meta: { reporterId: complaint.reporter.toString() },
  });
  return bytes;
}
