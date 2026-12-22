import mongoose from 'mongoose';
import {
  AVAILABILITY,
  DOC_VERIFICATION_STATUS,
  LISTING_STATUS,
  PHOTO_LIMITS,
  VERIFICATION_LEVEL,
  VERIFICATION_STATUS,
  VERIFICATION_TARGET,
  verificationTier,
  buildDetailsSchema,
  compactDetails,
  listingCompleteSchema,
} from '@pp/shared';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { decryptField, encryptField } from '../../lib/fieldCrypto.js';
import {
  readPrivateDocument,
  removeListingPhoto,
  removePrivateDocument,
  savePrivateDocument,
  saveListingPhoto,
} from '../../lib/storage/index.js';
import { logger } from '../../lib/logger.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { getCurrentForm, getFormVersion } from '../catalog/catalog.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { describeLocation, resolveListingLocation } from '../locations/location.service.js';
import { markListingChecksAnswered } from '../notifications/notification.service.js';
import { getUnlockPrice } from '../pricing/pricing.service.js';
import { assertListingSlot, maxImagesFor } from '../ownerPlans/ownerPlan.service.js';
import { Unlock } from '../payments/payment.model.js';
import { decryptPrivateForUnlock } from '../payments/payment.service.js';
import { Bookmark } from '../bookmarks/bookmark.model.js';
import { VerificationRequest } from '../trust/trust.model.js';
import { OwnerVerification } from '../verification/ownerVerification.model.js';
import { User } from '../users/user.model.js';
import { Listing, ListingPrivate } from './listing.model.js';

const S = LISTING_STATUS;
const issues = (list) => badRequest('Please check the highlighted fields', list);
// Server-built operators must be marked trusted: the global sanitizeFilter setting strips $-keys otherwise.
const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);

// ---------------------------------------------------------------- shapes sent to clients

const formFieldsFor = async (l) => (await getFormVersion(l.subcategoryKey, l.formVersion)).fields;

const photoView = (p) => ({
  id: p._id.toString(),
  url: p.url,
  thumbUrl: p.thumbUrl,
  width: p.width,
  height: p.height,
});

/**
 * What anyone may see. An explicit allow-list: nothing from ListingPrivate, no owner identity.
 * Add a field here only if it is safe for a visitor who has not paid.
 */
async function toPublicListing(l, sub) {
  return {
    id: l._id.toString(),
    title: l.title,
    description: l.description,
    rent: l.rent,
    availableFrom: l.availableFrom,
    availability: l.availability,
    subcategory: { key: sub.key, categoryKey: sub.categoryKey, name: sub.name, icon: sub.icon },
    location: await describeLocation(l.location?.key),
    details: l.details,
    fields: await formFieldsFor(l),
    photos: l.photos.map(photoView),
    publishedAt: l.publishedAt,
    lastConfirmedAt: l.lastConfirmedAt ?? null,
    postedBy: l.postedBy ?? null,
    verificationLevel: l.verificationLevel || 'none',
    verificationTier: verificationTier(l.verificationLevel),
    verified: Boolean(l.verificationLevel && l.verificationLevel !== 'none'),
    unlockPrice: await getUnlockPrice(l.subcategoryKey),
    locked: {
      phones: 2,
      whatsapp: true,
      address: true,
      map: true,
      nameplate: Boolean(l.hasNameplate),
    },
  };
}

/**
 * Key specs for a listing card, taken from the public details: bedrooms, bathrooms and size (sq ft).
 * Only numbers a listing actually has are included, so a shop card gets size and a flat gets all three.
 */
function cardSpecs(details = {}) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const specs = {
    bedrooms: num(details.bedrooms),
    bathrooms: num(details.bathrooms),
    sizeSqft: num(details.size_sqft),
  };
  return Object.fromEntries(Object.entries(specs).filter(([, v]) => v !== undefined));
}

async function toCard(l, subs) {
  const sub = subs.get(l.subcategoryKey);
  return {
    id: l._id.toString(),
    title: l.title,
    rent: l.rent,
    availability: l.availability,
    subcategory: sub ? { key: sub.key, name: sub.name } : { key: l.subcategoryKey },
    location: await describeLocation(l.location?.key),
    cover: l.photos[0] ? photoView(l.photos[0]) : null,
    photoCount: l.photos.length,
    specs: cardSpecs(l.details),
    publishedAt: l.publishedAt,
    postedBy: l.postedBy ?? null,
    featured: Boolean(l.featuredUntil && l.featuredUntil > new Date()),
    verificationLevel: l.verificationLevel || 'none',
    verificationTier: verificationTier(l.verificationLevel),
    verified: Boolean(l.verificationLevel && l.verificationLevel !== 'none'),
  };
}

function decryptPrivate(p) {
  if (!p) return null;
  return {
    phones: p.phones.map((ph) => ({ number: decryptField(ph.number), whatsapp: ph.whatsapp })),
    address: decryptField(p.address),
    geo: JSON.parse(decryptField(p.geo)),
  };
}

/** Everything about a listing, for its owner and for admins. */
async function toFullListing(l, { withPrivate }) {
  const sub = await Subcategory.findOne({ key: l.subcategoryKey }).lean();
  const priv = withPrivate ? await ListingPrivate.findOne({ listing: l._id }).lean() : null;
  return {
    id: l._id.toString(),
    subcategory: sub
      ? {
          key: sub.key,
          categoryKey: sub.categoryKey,
          name: sub.name,
          icon: sub.icon,
          priceUnits: sub.priceUnits,
        }
      : { key: l.subcategoryKey },
    formVersion: l.formVersion,
    fields: await formFieldsFor(l),
    title: l.title ?? '',
    description: l.description ?? '',
    rent: l.rent?.amount ? l.rent : null,
    availableFrom: l.availableFrom ?? '',
    locationKey: l.location?.key ?? '',
    location: await describeLocation(l.location?.key),
    details: l.details ?? {},
    photos: l.photos.map(photoView),
    private: withPrivate ? decryptPrivate(priv) : undefined,
    hasPrivate: l.hasPrivate,
    hasNameplate: Boolean(l.hasNameplate),
    postedBy: l.postedBy ?? null,
    verificationTier: verificationTier(l.verificationLevel),
    lastConfirmedAt: l.lastConfirmedAt ?? null,
    status: l.status,
    availability: l.availability,
    revision: l.revision,
    approvedRevision: l.approvedRevision,
    rejectionReason: l.rejectionReason ?? null,
    submittedAt: l.submittedAt ?? null,
    publishedAt: l.publishedAt ?? null,
    updatedAt: l.updatedAt,
    missing: missingParts(l),
  };
}

/** What still has to be filled in before review, as short keys the client can show. */
function missingParts(l) {
  const missing = [];
  if (!listingCompleteSchema.safeParse(baseValues(l)).success) missing.push('basics');
  if (!l.location?.key) missing.push('location');
  if (l.photos.length < PHOTO_LIMITS.min) missing.push('photos');
  if (!l.hasPrivate) missing.push('contact');
  return missing;
}

const baseValues = (l) => ({
  title: l.title,
  description: l.description,
  rent: l.rent?.amount ? { amount: l.rent.amount, unit: l.rent.unit } : undefined,
  availableFrom: l.availableFrom,
  locationKey: l.location?.key,
  details: l.details ?? {},
});

// ---------------------------------------------------------------- checks

async function findOwn(user, id) {
  const _id = oid(id);
  const l = _id && (await Listing.findOne({ _id, owner: user._id }));
  if (!l) throw notFound('Listing not found');
  return l;
}

/** Checks details against the listing's form version. partial=true for drafts. */
async function checkDetails(l, details, { partial }) {
  const fields = await formFieldsFor(l);
  const schema = partial ? buildDetailsSchema(fields).partial() : buildDetailsSchema(fields);
  const r = schema.safeParse(details ?? {});
  if (!r.success) {
    throw issues(
      r.error.issues.map((i) => ({ path: ['details', ...i.path].join('.'), message: i.message })),
    );
  }
  return compactDetails(r.data);
}

async function checkRentUnit(l, unit) {
  const sub = await Subcategory.findOne({ key: l.subcategoryKey }).lean();
  if (unit && !sub?.priceUnits.includes(unit)) {
    throw issues([{ path: 'rent.unit', message: 'This property type is not rented that way' }]);
  }
}

/** Applies a validated draft patch to the document (not saved). */
async function applyPatch(l, patch, { partial }) {
  if (patch.title !== undefined) l.title = patch.title;
  if (patch.description !== undefined) l.description = patch.description;
  if (patch.availableFrom !== undefined) l.availableFrom = patch.availableFrom;
  if (patch.postedBy !== undefined) l.postedBy = patch.postedBy;
  if (patch.rent !== undefined) {
    await checkRentUnit(l, patch.rent.unit);
    l.rent = patch.rent;
  }
  if (patch.locationKey !== undefined) l.location = await resolveListingLocation(patch.locationKey);
  if (patch.details !== undefined) {
    l.details = await checkDetails(l, patch.details, { partial });
    l.markModified('details');
  }
}

/** Everything a listing needs before review. Throws with the list of problems. */
async function checkComplete(l) {
  const r = listingCompleteSchema.safeParse(baseValues(l));
  const problems = r.success
    ? []
    : r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  if (r.success) {
    await checkRentUnit(l, l.rent.unit);
    await resolveListingLocation(l.location.key);
  }
  try {
    await checkDetails(l, l.details, { partial: false });
  } catch (err) {
    problems.push(...(err.details ?? []));
  }
  if (l.photos.length < PHOTO_LIMITS.min)
    problems.push({ path: 'photos', message: 'Add at least one photo' });
  if (!l.hasPrivate) {
    problems.push({
      path: 'private',
      message: 'Add the contact numbers, address and map location',
    });
  }
  if (problems.length) throw badRequest('Some parts of the listing are not finished', problems);
}

/**
 * Saves a change to what renters see. A live or waiting listing goes (back) to review, so nothing
 * unreviewed is ever public. The revision guard stops two tabs from overwriting each other.
 */
async function saveContentChange(l) {
  const before = l.revision;
  if (l.status === S.PUBLISHED || l.status === S.PENDING) {
    await checkComplete(l);
    if (l.status === S.PUBLISHED) {
      l.status = S.PENDING;
      l.submittedAt = new Date();
    }
  }
  l.revision = before + 1;
  const res = await Listing.updateOne(
    { _id: l._id, revision: before },
    { $set: definedOnly(CONTENT_KEYS, l) },
  );
  if (!res.matchedCount)
    throw conflict('This listing was changed in another window. Reload and try again.');
}

const CONTENT_KEYS = [
  'title',
  'description',
  'rent',
  'availableFrom',
  'location',
  'details',
  'photos',
  'hasPrivate',
  'hasNameplate',
  'postedBy',
  'status',
  'submittedAt',
  'revision',
];
const definedOnly = (keys, doc) =>
  Object.fromEntries(keys.filter((k) => doc[k] !== undefined).map((k) => [k, doc[k]]));

function assertEditable(l) {
  if (l.status === S.ARCHIVED)
    throw conflict('This listing is hidden. Show it again before editing.');
}

// ---------------------------------------------------------------- owner actions

export async function getOwnerListingEligibility(user) {
  const [fresh, docVerif, pendingReq] = await Promise.all([
    User.findById(user._id).select('contactPhone whatsappPhone verificationLevel').lean(),
    OwnerVerification.findOne({ owner: user._id })
      .select('identity.status ownership.status')
      .lean(),
    VerificationRequest.exists({
      owner: user._id,
      targetType: VERIFICATION_TARGET.OWNER,
      status: VERIFICATION_STATUS.PENDING,
    }),
  ]);

  const hasContactPhone = Boolean(fresh?.contactPhone);
  const hasWhatsappPhone = Boolean(fresh?.whatsappPhone);
  const isVerified = Boolean(
    fresh?.verificationLevel && fresh.verificationLevel !== VERIFICATION_LEVEL.NONE,
  );
  const hasPendingVerification =
    !isVerified &&
    (docVerif?.identity?.status === DOC_VERIFICATION_STATUS.PENDING ||
      docVerif?.ownership?.status === DOC_VERIFICATION_STATUS.PENDING ||
      Boolean(pendingReq));
  const verificationStatus = isVerified
    ? 'approved'
    : hasPendingVerification
      ? 'pending'
      : 'not_submitted';

  const missing = [];
  if (!hasContactPhone) missing.push('contactPhone');
  if (!hasWhatsappPhone) missing.push('whatsappPhone');
  if (!isVerified) missing.push('ownerVerification');

  return {
    eligible: missing.length === 0,
    hasContactPhone,
    hasWhatsappPhone,
    contactPhone: fresh?.contactPhone ?? null,
    whatsappPhone: fresh?.whatsappPhone ?? null,
    verificationStatus,
    missing,
  };
}

async function assertOwnerCanCreateListing(user) {
  const status = await getOwnerListingEligibility(user);
  if (!status.eligible) {
    throw forbidden(
      'Please add both your Normal and WhatsApp phone numbers and complete Owner Verification before creating a listing.',
    );
  }
}

export async function createListing(user, { subcategoryKey, ...patch }) {
  await assertOwnerCanCreateListing(user);
  const form = await getCurrentForm(subcategoryKey); // 404 if the type is switched off
  const l = new Listing({
    owner: user._id,
    subcategoryKey,
    categoryKey: form.subcategory.categoryKey,
    formVersion: form.version,
    // A verified owner's new listing carries their badge straight away.
    verificationLevel:
      (await User.findById(user._id).select('verificationLevel').lean())?.verificationLevel ||
      'none',
  });
  await applyPatch(l, patch, { partial: true });
  await l.save();
  return toFullListing(l, { withPrivate: true });
}

export async function listMyListings(user) {
  const rows = await Listing.find({ owner: user._id }).sort({ updatedAt: -1 }).limit(200).lean();
  const subs = await subcategoryMap(rows);
  return Promise.all(
    rows.map(async (l) => ({
      ...(await toCard(l, subs)),
      status: l.status,
      rejectionReason: l.rejectionReason ?? null,
      hiddenReason: l.hiddenReason ?? null,
      featuredUntil: l.featuredUntil && l.featuredUntil > new Date() ? l.featuredUntil : null,
      updatedAt: l.updatedAt,
      missing: missingParts(l),
    })),
  );
}

export async function getMyListing(user, id) {
  return toFullListing(await findOwn(user, id), { withPrivate: true });
}

export async function updateMyListing(user, id, patch) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const partial = l.status === S.DRAFT || l.status === S.REJECTED;
  await applyPatch(l, patch, { partial });
  await saveContentChange(l);
  return toFullListing(l, { withPrivate: true });
}

export async function setMyListingPrivate(user, id, data, req) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const encrypted = {
    phones: data.phones.map((p) => ({ number: encryptField(p.number), whatsapp: p.whatsapp })),
    address: encryptField(data.address),
    geo: encryptField(JSON.stringify(data.geo)),
  };
  await ListingPrivate.updateOne(
    { listing: l._id },
    { $set: { ...encrypted, owner: user._id }, $setOnInsert: { listing: l._id } },
    { upsert: true },
  );
  l.hasPrivate = true;
  await saveContentChange(l);
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_PRIVATE_UPDATED,
    targetType: 'listing',
    targetId: l._id,
  });
  return toFullListing(l, { withPrivate: true });
}

export async function addMyListingPhoto(user, id, buffer) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const maxPhotos = Math.min(PHOTO_LIMITS.max, await maxImagesFor(user._id));
  if (l.photos.length >= maxPhotos) {
    throw forbidden(
      `Your plan allows ${maxPhotos} photos per listing. Upgrade your plan to add more.`,
      'PLAN_LIMIT_REACHED',
    );
  }
  const photo = await saveListingPhoto(buffer);
  l.photos.push(photo);
  try {
    await saveContentChange(l);
  } catch (err) {
    await removeListingPhoto(photo.storageKey);
    throw err;
  }
  return toFullListing(l, { withPrivate: true });
}

export async function removeMyListingPhoto(user, id, photoId) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const photo = l.photos.id(photoId);
  if (!photo) throw notFound('Photo not found');
  const { storageKey } = photo;
  l.photos.pull(photo._id);
  await saveContentChange(l);
  await removeListingPhoto(storageKey).catch((err) =>
    logger.warn({ err }, 'Could not remove photo file'),
  );
  return toFullListing(l, { withPrivate: true });
}

export async function reorderMyListingPhotos(user, id, ids) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const current = l.photos.map((p) => p._id.toString());
  if (
    ids.length !== current.length ||
    !ids.every((i) => current.includes(i)) ||
    new Set(ids).size !== ids.length
  ) {
    throw badRequest('Send every photo exactly once');
  }
  l.photos = ids.map((i) => l.photos.id(i).toObject());
  await saveContentChange(l);
  return toFullListing(l, { withPrivate: true });
}

export async function submitMyListing(user, id, req) {
  await assertOwnerCanCreateListing(user);
  const l = await findOwn(user, id);
  if (l.status !== S.DRAFT && l.status !== S.REJECTED)
    throw conflict('This listing is already submitted');
  await checkComplete(l);
  // Owner plan: a listing sent for review takes a live slot.
  if (l.availability !== AVAILABILITY.RENTED) await assertListingSlot(user._id, l._id);
  const res = await Listing.updateOne(
    { _id: l._id, revision: l.revision, status: l.status },
    { $set: { status: S.PENDING, submittedAt: new Date() } },
  );
  if (!res.matchedCount)
    throw conflict('This listing was changed in another window. Reload and try again.');
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_SUBMITTED,
    targetType: 'listing',
    targetId: l._id,
  });
  return getMyListing(user, id);
}

/** Availability is not reviewed: owners must be able to mark a property rented at once. */
export async function setMyListingAvailability(user, id, availability, req) {
  const l = await findOwn(user, id);
  // Back from rented to available puts a live listing back in a slot.
  const takesSlot = l.status === S.PUBLISHED || l.status === S.PENDING;
  if (takesSlot && l.availability === AVAILABILITY.RENTED && availability !== AVAILABILITY.RENTED) {
    await assertListingSlot(user._id, l._id);
  }
  const now = new Date();
  await Listing.updateOne(
    { _id: l._id },
    {
      $set: {
        availability,
        availabilityUpdatedAt: now,
        ...(availability === AVAILABILITY.AVAILABLE ? { lastConfirmedAt: now } : {}),
      },
    },
  );
  await markListingChecksAnswered(l._id, availability);
  if (req) {
    await audit(req, {
      actorId: user._id,
      action: AUDIT_ACTIONS.AVAILABILITY_UPDATED,
      targetType: 'listing',
      targetId: l._id,
      meta: { availability },
    });
  }
  return getMyListing(user, id);
}

/** Admins can also update a listing's availability directly (audited). */
export async function setAdminListingAvailability(id, availability, req) {
  const _id = oid(id);
  const l = _id && (await Listing.findById(_id));
  if (!l) throw notFound('Listing not found');
  const now = new Date();
  const updated = await Listing.findOneAndUpdate(
    { _id: l._id },
    {
      $set: {
        availability,
        availabilityUpdatedAt: now,
        ...(availability === AVAILABILITY.AVAILABLE ? { lastConfirmedAt: now } : {}),
      },
    },
    { returnDocument: 'after' },
  );
  await markListingChecksAnswered(l._id, availability);
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.AVAILABILITY_UPDATED,
    targetType: 'listing',
    targetId: l._id,
    meta: { availability, byAdmin: true },
  });
  return toFullListing(updated, { withPrivate: false });
}

export async function archiveMyListing(user, id, req) {
  const l = await findOwn(user, id);
  if (l.status === S.DRAFT) throw conflict('Drafts are not public. Delete the draft instead.');
  if (l.status === S.ARCHIVED) return getMyListing(user, id);
  await Listing.updateOne(
    { _id: l._id, status: l.status },
    { $set: { status: S.ARCHIVED, hiddenReason: 'owner' } },
  );
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_ARCHIVED,
    targetType: 'listing',
    targetId: l._id,
  });
  return getMyListing(user, id);
}

/** Back to live only if what was approved is exactly what is there now; otherwise back to draft. */
export async function restoreMyListing(user, id, req) {
  const l = await findOwn(user, id);
  if (l.status !== S.ARCHIVED) throw conflict('This listing is not hidden');
  const status = l.approvedRevision === l.revision ? S.PUBLISHED : S.DRAFT;
  if (status === S.PUBLISHED && l.availability !== AVAILABILITY.RENTED) {
    await assertListingSlot(user._id, l._id);
  }
  await Listing.updateOne(
    { _id: l._id, status: S.ARCHIVED },
    { $set: { status, hiddenReason: null } },
  );
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_RESTORED,
    targetType: 'listing',
    targetId: l._id,
    meta: { status },
  });
  return getMyListing(user, id);
}

/** Only listings that were never public can be deleted; others are hidden (archived). */
export async function deleteMyListing(user, id, req) {
  const l = await findOwn(user, id);
  if (l.firstPublishedAt || (l.status !== S.DRAFT && l.status !== S.REJECTED)) {
    throw conflict('Only drafts can be deleted. Hide this listing instead.');
  }
  await Listing.deleteOne({ _id: l._id });
  await ListingPrivate.deleteOne({ listing: l._id });
  await Promise.all(l.photos.map((p) => removeListingPhoto(p.storageKey).catch(() => {})));
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_DELETED,
    targetType: 'listing',
    targetId: l._id,
  });
}

// ---------------------------------------------------------------- admin review

/**
 * Listing counts per owner: total and live (published). ADMIN USE ONLY: never call this from a public or
 * owner-facing endpoint. Owners get their own numbers from their own listings (owner analytics).
 */
export async function countListingsByOwner(ownerIds) {
  if (!ownerIds.length) return new Map();
  // One row per owner and property type (flat, shop, ...), then folded into one entry per owner.
  const rows = await Listing.aggregate([
    { $match: { owner: inList(ownerIds) } },
    {
      $group: {
        _id: { owner: '$owner', type: '$subcategoryKey' },
        total: { $sum: 1 },
        live: { $sum: { $cond: [{ $eq: ['$status', S.PUBLISHED] }, 1, 0] } },
      },
    },
  ]);
  const subs = await Subcategory.find({ key: inList([...new Set(rows.map((r) => r._id.type))]) })
    .select('key name')
    .lean();
  const typeName = new Map(subs.map((x) => [x.key, x.name?.en || x.key]));
  const byOwner = new Map();
  for (const r of rows) {
    const id = r._id.owner.toString();
    const entry = byOwner.get(id) ?? { total: 0, live: 0, byType: [] };
    entry.total += r.total;
    entry.live += r.live;
    entry.byType.push({
      key: r._id.type,
      name: typeName.get(r._id.type) ?? r._id.type,
      total: r.total,
      live: r.live,
    });
    byOwner.set(id, entry);
  }
  for (const e of byOwner.values())
    e.byType.sort((x, y) => y.total - x.total || x.name.localeCompare(y.name));
  return byOwner;
}

export async function listForAdmin({ status, ownerId, page, limit }) {
  const filter = status ? { status } : {};
  if (ownerId) filter.owner = oid(ownerId);
  const sort = status === S.PENDING ? { submittedAt: 1 } : { updatedAt: -1 };
  const [rows, total] = await Promise.all([
    Listing.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  const subs = await subcategoryMap(rows);
  const owners = new Map(
    (
      await User.find({ _id: inList(rows.map((r) => r.owner)) })
        .select('name phone email')
        .lean()
    ).map((u) => [u._id.toString(), u]),
  );
  const items = await Promise.all(
    rows.map(async (l) => ({
      ...(await toCard(l, subs)),
      status: l.status,
      submittedAt: l.submittedAt ?? null,
      owner: {
        id: l.owner.toString(),
        name: owners.get(l.owner.toString())?.name ?? '',
        phone: owners.get(l.owner.toString())?.phone ?? null,
        email: owners.get(l.owner.toString())?.email ?? null,
      },
    })),
  );
  // When one owner is picked, say who it is even if they have no listings in this view.
  const owner = ownerId
    ? await User.findById(oid(ownerId)).select('name phone email').lean()
    : null;
  const ownerCounts = owner ? await countListingsByOwner([owner._id]) : null;
  return {
    items,
    total,
    page,
    limit,
    ...(owner
      ? {
          owner: {
            id: owner._id.toString(),
            name: owner.name,
            phone: owner.phone ?? null,
            email: owner.email ?? null,
            listings: ownerCounts.get(owner._id.toString()) ?? { total: 0, live: 0, byType: [] },
          },
        }
      : {}),
  };
}

/**
 * Admin overview of property owners and agents: how many listings each has, split by property
 * type (flat, shop, ...). Most listings first. ADMIN ONLY.
 */
export async function listOwnersForAdmin({ search, page, limit }) {
  const filter = { roles: inList(['owner', 'agent']) };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const digits = search.replace(/\D/g, '');
    filter.$or = mongoose.trusted([
      { name: rx },
      { email: rx },
      ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits)) }] : []),
    ]);
  }
  const owners = await User.find(filter)
    .select('name phone email roles status verificationLevel createdAt')
    .lean();
  const counts = await countListingsByOwner(owners.map((o) => o._id));
  const empty = { total: 0, live: 0, byType: [] };
  const rows = owners
    .map((o) => ({
      id: o._id.toString(),
      name: o.name,
      phone: o.phone ?? null,
      email: o.email ?? null,
      roles: o.roles,
      status: o.status,
      tier: verificationTier(o.verificationLevel),
      joinedAt: o.createdAt,
      listings: counts.get(o._id.toString()) ?? empty,
    }))
    .sort((a, b) => b.listings.total - a.listings.total || a.name.localeCompare(b.name));

  // Totals by property type across every owner shown, for the summary cards.
  const typeTotals = new Map();
  for (const r of rows) {
    for (const t of r.listings.byType) {
      const cur = typeTotals.get(t.key) ?? { key: t.key, name: t.name, total: 0, owners: 0 };
      cur.total += t.total;
      cur.owners += 1;
      typeTotals.set(t.key, cur);
    }
  }
  return {
    items: rows.slice((page - 1) * limit, page * limit),
    total: rows.length,
    page,
    limit,
    summary: {
      owners: rows.length,
      withListings: rows.filter((r) => r.listings.total > 0).length,
      listings: rows.reduce((n, r) => n + r.listings.total, 0),
      byType: [...typeTotals.values()].sort((a, b) => b.total - a.total),
    },
  };
}

/** Admins see locked information to check a listing. Every view is audited. */
export async function getForAdmin(id, req) {
  const _id = oid(id);
  const l = _id && (await Listing.findById(_id));
  if (!l) throw notFound('Listing not found');
  const owner = await User.findById(l.owner).select('name phone email roles createdAt').lean();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.LISTING_PRIVATE_VIEWED,
    targetType: 'listing',
    targetId: l._id,
  });
  return {
    ...(await toFullListing(l, { withPrivate: true })),
    owner: owner && {
      id: owner._id.toString(),
      name: owner.name,
      phone: owner.phone,
      email: owner.email,
      roles: owner.roles,
      joinedAt: owner.createdAt,
    },
  };
}

async function review(id, revision, update, action, req, meta) {
  const _id = oid(id);
  if (!_id) throw notFound('Listing not found');
  const l = await Listing.findOneAndUpdate({ _id, status: S.PENDING, revision }, update, {
    returnDocument: 'after',
  });
  if (!l) {
    const exists = await Listing.findById(_id).lean();
    if (!exists) throw notFound('Listing not found');
    throw conflict(
      exists.status !== S.PENDING
        ? 'This listing is no longer waiting for review'
        : 'The owner changed this listing after you opened it. Reload and check again.',
    );
  }
  await audit(req, {
    actorId: req.user._id,
    action,
    targetType: 'listing',
    targetId: l._id,
    meta: { revision, ...meta },
  });
  return toFullListing(l, { withPrivate: false });
}

export async function approveListing(id, { revision }, req) {
  const now = new Date();
  const existing =
    oid(id) &&
    (await Listing.findById(oid(id)).select('firstPublishedAt owner availability').lean());
  // The owner's plan may have shrunk since they sent it: going live still needs a free slot.
  if (existing && existing.availability !== AVAILABILITY.RENTED) {
    await assertListingSlot(existing.owner, existing._id).catch((err) => {
      throw conflict(`Can't publish yet: the owner is at their plan's limit. (${err.message})`);
    });
  }
  return review(
    id,
    revision,
    {
      $set: {
        status: S.PUBLISHED,
        approvedRevision: revision,
        publishedAt: now,
        reviewedAt: now,
        reviewedBy: req.user._id,
        rejectionReason: null,
        ...(existing && !existing.firstPublishedAt ? { firstPublishedAt: now } : {}),
      },
    },
    AUDIT_ACTIONS.LISTING_APPROVED,
    req,
  );
}

export async function rejectListing(id, { revision, reason }, req) {
  return review(
    id,
    revision,
    {
      $set: {
        status: S.REJECTED,
        rejectionReason: reason,
        reviewedAt: new Date(),
        reviewedBy: req.user._id,
      },
    },
    AUDIT_ACTIONS.LISTING_REJECTED,
    req,
    { reason },
  );
}

// ---------------------------------------------------------------- public

async function subcategoryMap(rows) {
  const keys = [...new Set(rows.map((r) => r.subcategoryKey))];
  const subs = await Subcategory.find({ key: inList(keys) }).lean();
  return new Map(subs.map((s) => [s.key, s]));
}

/** Subcategories whose type and category are both switched on. */
export async function visibleSubcategoryKeys() {
  const cats = await Category.find({ active: true }).select('key').lean();
  const subs = await Subcategory.find({ active: true, categoryKey: inList(cats.map((c) => c.key)) })
    .select('key')
    .lean();
  return subs.map((s) => s.key);
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORT_MAP = {
  newest: { publishedAt: -1 },
  rent_asc: { 'rent.amount': 1, publishedAt: -1 },
  rent_desc: { 'rent.amount': -1, publishedAt: -1 },
};

export async function listPublic({
  q,
  subcategory,
  category,
  location,
  availability,
  rentUnit,
  minRent,
  maxRent,
  bedrooms,
  furnishing,
  tenantType,
  gender,
  sort = 'newest',
  page,
  limit,
}) {
  const visible = await visibleSubcategoryKeys();
  const keys = visible.filter((k) => !subcategory || k === subcategory);
  const filter = { status: S.PUBLISHED, subcategoryKey: inList(keys) };
  if (category) filter.categoryKey = category;
  if (location) filter['location.path'] = location;
  // Rented properties are taken out of search and browsing; their page stays for people who unlocked them.
  if (availability === AVAILABILITY.RENTED) return { items: [], total: 0, page, limit };
  filter.availability = availability || mongoose.trusted({ $ne: AVAILABILITY.RENTED });
  if (rentUnit) filter['rent.unit'] = rentUnit;
  if (minRent !== undefined || maxRent !== undefined) {
    filter['rent.amount'] = mongoose.trusted({
      ...(minRent !== undefined ? { $gte: minRent } : {}),
      ...(maxRent !== undefined ? { $lte: maxRent } : {}),
    });
  }
  if (q) {
    // A RegExp value, not a $regex operator: the global sanitizeFilter leaves it alone.
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = mongoose.trusted([{ title: rx }, { description: rx }]);
  }
  if (bedrooms !== undefined) filter['details.bedrooms'] = mongoose.trusted({ $gte: bedrooms });
  if (furnishing) filter['details.furnishing'] = furnishing;
  if (tenantType) filter['details.tenant_type'] = tenantType;
  if (gender) filter['details.gender'] = gender;

  // Featured listings come first in the default order (the job clears featuredUntil when it ends).
  const sortSpec =
    sort === 'newest' || !SORT_MAP[sort] ? { featuredUntil: -1, publishedAt: -1 } : SORT_MAP[sort];
  const query = Listing.find(filter);
  const countQuery = Listing.countDocuments(filter);
  const [rows, total] = await Promise.all([
    query
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    countQuery,
  ]);
  const subs = await subcategoryMap(rows);
  return { items: await Promise.all(rows.map((l) => toCard(l, subs))), total, page, limit };
}

export async function getPublic(id, user) {
  const _id = oid(id);
  const l = _id && (await Listing.findOne({ _id, status: S.PUBLISHED }).lean());
  if (!l || !(await visibleSubcategoryKeys()).includes(l.subcategoryKey))
    throw notFound('Listing not found');
  if (!user || !l.owner.equals(user._id)) {
    await Listing.updateOne({ _id: l._id }, { $inc: { viewCount: 1 } });
  }
  const sub = await Subcategory.findOne({ key: l.subcategoryKey }).lean();
  const base = await toPublicListing(l, sub);
  if (!user) return { ...base, unlocked: false, bookmarked: false };
  const [unlock, saved] = await Promise.all([
    Unlock.findOne({ user: user._id, listing: l._id }).lean(),
    Bookmark.exists({ user: user._id, listing: l._id }),
  ]);
  const bookmarked = Boolean(saved);
  if (!unlock) return { ...base, unlocked: false, bookmarked };
  const [priv, owner] = await Promise.all([
    ListingPrivate.findOne({ listing: l._id }).lean(),
    User.findById(l.owner).select('contactPhone whatsappPhone').lean(),
  ]);
  const privData = decryptPrivateForUnlock(priv);
  if (privData) {
    privData.ownerContact =
      owner?.contactPhone || owner?.whatsappPhone
        ? {
            contactPhone: owner.contactPhone ?? null,
            whatsappPhone: owner.whatsappPhone ?? null,
          }
        : null;
  }
  return {
    ...base,
    unlocked: true,
    bookmarked,
    unlockedAt: unlock.createdAt,
    private: privData,
  };
}

// ---------------------------------------------------------------- house nameplate (locked)

/**
 * The nameplate photo is locked like the address: it is stored encrypted and only its owner, an
 * admin, or a renter who unlocked the listing can load it. Changing it sends a live listing back
 * to review, like any other change.
 */
export async function setMyNameplate(user, id, buffer, req) {
  const l = await findOwn(user, id);
  assertEditable(l);
  if (!l.hasPrivate) {
    throw conflict('Add the contact numbers, address and map location first');
  }
  const key = await savePrivateDocument(buffer);
  const before = await ListingPrivate.findOneAndUpdate(
    { listing: l._id },
    { $set: { nameplateKey: key } },
  ).lean();
  l.hasNameplate = true;
  try {
    await saveContentChange(l);
  } catch (err) {
    await ListingPrivate.updateOne(
      { listing: l._id },
      before?.nameplateKey
        ? { $set: { nameplateKey: before.nameplateKey } }
        : { $unset: { nameplateKey: 1 } },
    );
    await removePrivateDocument(key);
    throw err;
  }
  if (before?.nameplateKey) await removePrivateDocument(before.nameplateKey);
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_NAMEPLATE_UPDATED,
    targetType: 'listing',
    targetId: l._id,
    meta: { change: 'set' },
  });
  return toFullListing(l, { withPrivate: true });
}

export async function removeMyNameplate(user, id, req) {
  const l = await findOwn(user, id);
  assertEditable(l);
  const before = await ListingPrivate.findOneAndUpdate(
    { listing: l._id },
    { $unset: { nameplateKey: 1 } },
  ).lean();
  if (!before?.nameplateKey) throw notFound('This listing has no nameplate photo');
  l.hasNameplate = false;
  await saveContentChange(l);
  await removePrivateDocument(before.nameplateKey);
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.LISTING_NAMEPLATE_UPDATED,
    targetType: 'listing',
    targetId: l._id,
    meta: { change: 'removed' },
  });
  return toFullListing(l, { withPrivate: true });
}

/** Image bytes for the owner, an admin, or a renter with an unlock. Everyone else gets 403/404. */
export async function getNameplate(user, id) {
  const _id = oid(id);
  const l = _id && (await Listing.findById(_id).select('owner').lean());
  if (!l) throw notFound('Listing not found');
  const allowed =
    l.owner.equals(user._id) ||
    user.hasRole?.('admin') ||
    (await Unlock.exists({ user: user._id, listing: l._id }));
  if (!allowed) throw forbidden('Unlock this property to see its nameplate');
  const priv = await ListingPrivate.findOne({ listing: l._id }).select('nameplateKey').lean();
  const bytes = await readPrivateDocument(priv?.nameplateKey);
  if (!bytes) throw notFound('This listing has no nameplate photo');
  return bytes;
}
