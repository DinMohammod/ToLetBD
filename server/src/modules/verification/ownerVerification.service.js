import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  DOC_VERIFICATION_STATUS as DS,
  LIVENESS_PROMPTS,
  LIVENESS_PROMPT_KEYS,
  VERIFICATION_LEVEL as LV,
  verificationTier,
} from '@pp/shared';
import { conflict, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import {
  readPrivateDocument,
  removePrivateDocument,
  savePrivateDocument,
} from '../../lib/storage/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { countListingsByOwner } from '../listings/listing.service.js';
import { User } from '../users/user.model.js';
import { OwnerVerification } from './ownerVerification.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const randomPrompt = () => LIVENESS_PROMPT_KEYS[crypto.randomInt(LIVENESS_PROMPT_KEYS.length)];

const KEY_FIELDS =
  '+identity.nidFrontKey +identity.nidBackKey +identity.selfieKey +ownership.documentKey';
const DOCUMENT_FIELD = {
  nid_front: 'identity.nidFrontKey',
  nid_back: 'identity.nidBackKey',
  selfie: 'identity.selfieKey',
  ownership: 'ownership.documentKey',
};

// Verification levels, lowest first. Approvals only ever raise a level, never lower one.
const LEVEL_RANK = [LV.NONE, LV.IDENTITY, LV.OWNERSHIP, LV.SITE_VISIT];
const rank = (level) => Math.max(0, LEVEL_RANK.indexOf(level || LV.NONE));

/** Status only: no storage keys, no URLs. Safe for the owner and the admin list. */
function partView(part, { withPrompt = false, withDocType = false } = {}) {
  return {
    status: part?.status || DS.UNVERIFIED,
    submittedAt: part?.submittedAt ?? null,
    reviewedAt: part?.reviewedAt ?? null,
    reviewNote: part?.reviewNote || '',
    ...(withDocType ? { docType: part?.docType ?? null } : {}),
    ...(withPrompt ? { livenessPrompt: LIVENESS_PROMPTS[part?.livenessPrompt] ?? null } : {}),
  };
}

/** The owner's record (lean, without storage keys), created on first use. */
async function findOrCreate(ownerId) {
  await OwnerVerification.updateOne(
    { owner: ownerId },
    { $setOnInsert: { owner: ownerId, nextLivenessPrompt: randomPrompt() } },
    { upsert: true },
  );
  return OwnerVerification.findOne({ owner: ownerId }).lean();
}

export async function getMyVerification(user) {
  const [doc, fresh] = await Promise.all([
    findOrCreate(user._id),
    User.findById(user._id).select('verificationLevel').lean(),
  ]);
  return {
    identity: partView(doc.identity, { withPrompt: true }),
    ownership: partView(doc.ownership, { withDocType: true }),
    livenessPrompt: LIVENESS_PROMPTS[doc.nextLivenessPrompt],
    tier: verificationTier(fresh?.verificationLevel),
  };
}

const assertCanSubmit = (part, label) => {
  if (part?.status === DS.PENDING) throw conflict(`Your ${label} is already waiting for review`);
  if (part?.status === DS.APPROVED) throw conflict(`Your ${label} is already approved`);
};

/** Saves every buffer, or none: if one fails the ones already written are removed. */
async function saveAll(buffers) {
  const keys = [];
  try {
    for (const b of buffers) keys.push(await savePrivateDocument(b));
    return keys;
  } catch (err) {
    await Promise.all(keys.map((k) => removePrivateDocument(k)));
    throw err;
  }
}

const removeQuietly = (keys) =>
  Promise.all(keys.filter(Boolean).map((k) => removePrivateDocument(k))).catch((err) =>
    logger.warn({ err }, 'Could not remove an old verification document'),
  );

export async function submitIdentity(user, { nidFront, nidBack, selfie }, req) {
  const current = await findOrCreate(user._id);
  assertCanSubmit(current.identity, 'ID verification');
  const [nidFrontKey, nidBackKey, selfieKey] = await saveAll([nidFront, nidBack, selfie]);
  const old = await OwnerVerification.findOneAndUpdate(
    // Guard against a double submit: only a part that is not pending or approved can change.
    { _id: current._id, 'identity.status': inList([DS.UNVERIFIED, DS.REJECTED]) },
    {
      $set: {
        'identity.status': DS.PENDING,
        'identity.nidFrontKey': nidFrontKey,
        'identity.nidBackKey': nidBackKey,
        'identity.selfieKey': selfieKey,
        'identity.livenessPrompt': current.nextLivenessPrompt,
        'identity.submittedAt': new Date(),
        'identity.reviewNote': '',
        nextLivenessPrompt: randomPrompt(),
      },
      $unset: { 'identity.reviewedAt': 1, 'identity.reviewedBy': 1 },
    },
  ).select(KEY_FIELDS);
  if (!old) {
    await removeQuietly([nidFrontKey, nidBackKey, selfieKey]);
    throw conflict('Your ID verification is already waiting for review');
  }
  await removeQuietly([
    old.identity?.nidFrontKey,
    old.identity?.nidBackKey,
    old.identity?.selfieKey,
  ]);
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VERIFICATION_SUBMITTED,
    targetType: 'user',
    targetId: user._id,
    meta: { part: 'identity', via: 'documents' },
  });
  return getMyVerification(user);
}

export async function submitOwnership(user, { docType }, buffer, req) {
  const current = await findOrCreate(user._id);
  assertCanSubmit(current.ownership, 'ownership proof');
  const [documentKey] = await saveAll([buffer]);
  const old = await OwnerVerification.findOneAndUpdate(
    { _id: current._id, 'ownership.status': inList([DS.UNVERIFIED, DS.REJECTED]) },
    {
      $set: {
        'ownership.status': DS.PENDING,
        'ownership.docType': docType,
        'ownership.documentKey': documentKey,
        'ownership.submittedAt': new Date(),
        'ownership.reviewNote': '',
      },
      $unset: { 'ownership.reviewedAt': 1, 'ownership.reviewedBy': 1 },
    },
  ).select(KEY_FIELDS);
  if (!old) {
    await removeQuietly([documentKey]);
    throw conflict('Your ownership proof is already waiting for review');
  }
  await removeQuietly([old.ownership?.documentKey]);
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.VERIFICATION_SUBMITTED,
    targetType: 'user',
    targetId: user._id,
    meta: { part: 'ownership', docType, via: 'documents' },
  });
  return getMyVerification(user);
}

// ---------------------------------------------------------------- admin

function adminView(doc, owner, listings) {
  return {
    id: doc._id.toString(),
    owner: owner
      ? {
          id: owner._id.toString(),
          name: owner.name,
          phone: owner.phone ?? null,
          email: owner.email ?? null,
          roles: owner.roles,
          verificationLevel: owner.verificationLevel || LV.NONE,
          tier: verificationTier(owner.verificationLevel),
          listings: listings ?? { total: 0, live: 0, byType: [] },
        }
      : null,
    identity: partView(doc.identity, { withPrompt: true }),
    ownership: partView(doc.ownership, { withDocType: true }),
    updatedAt: doc.updatedAt,
  };
}

const SUBMITTED_STATUSES = [DS.PENDING, DS.APPROVED, DS.REJECTED];

export async function listForAdmin({ status = 'pending' } = {}) {
  const filter =
    status === 'all'
      ? {
          $or: [
            { 'identity.status': inList(SUBMITTED_STATUSES) },
            { 'ownership.status': inList(SUBMITTED_STATUSES) },
          ],
        }
      : { $or: [{ 'identity.status': status }, { 'ownership.status': status }] };
  const docs = await OwnerVerification.find(filter).sort({ updatedAt: 1 }).limit(200).lean();
  if (!docs.length) return [];
  const owners = await User.find({ _id: inList(docs.map((d) => d.owner)) })
    .select('name phone email roles verificationLevel')
    .lean();
  const byId = new Map(owners.map((o) => [o._id.toString(), o]));
  const counts = await countListingsByOwner(docs.map((d) => d.owner));
  return docs.map((d) =>
    adminView(d, byId.get(d.owner.toString()), counts.get(d.owner.toString())),
  );
}

export async function getDocumentForAdmin(id, kind, req) {
  const _id = oid(id);
  const doc = _id && (await OwnerVerification.findById(_id).select(KEY_FIELDS).lean());
  if (!doc) throw notFound('Verification not found');
  const key = DOCUMENT_FIELD[kind].split('.').reduce((o, k) => o?.[k], doc);
  const bytes = await readPrivateDocument(key);
  if (!bytes) throw notFound('Document not found');
  // Opening someone's NID is recorded, like every other admin action on personal data.
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.VERIFICATION_DOCUMENT_VIEWED,
    targetType: 'user',
    targetId: doc.owner,
    meta: { document: kind },
  });
  return bytes;
}

/** Raises the owner's level and the level of each of their listings that is lower. */
async function applyLevel(ownerId, level, now) {
  const lower = LEVEL_RANK.slice(0, rank(level));
  await User.updateOne(
    { _id: ownerId, verificationLevel: inList(lower.concat([null])) },
    { $set: { verificationLevel: level, verifiedAt: now } },
  );
  await Listing.updateMany(
    { owner: ownerId, verificationLevel: inList(lower.concat([null])) },
    { $set: { verificationLevel: level, verifiedAt: now } },
  );
}

export async function reviewForAdmin(id, { part, action, note }, req) {
  const _id = oid(id);
  if (!_id) throw notFound('Verification not found');
  const now = new Date();
  const status = action === 'approve' ? DS.APPROVED : DS.REJECTED;
  const doc = await OwnerVerification.findOneAndUpdate(
    { _id, [`${part}.status`]: DS.PENDING },
    {
      $set: {
        [`${part}.status`]: status,
        [`${part}.reviewNote`]: note ?? '',
        [`${part}.reviewedAt`]: now,
        [`${part}.reviewedBy`]: req.user._id,
      },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!doc) {
    const exists = await OwnerVerification.exists({ _id });
    if (!exists) throw notFound('Verification not found');
    throw conflict('This part is not waiting for review');
  }

  // ID Verified needs the identity part; Fully Verified needs identity AND ownership proof.
  const idOk = doc.identity?.status === DS.APPROVED;
  const ownershipOk = doc.ownership?.status === DS.APPROVED;
  if (idOk) await applyLevel(doc.owner, ownershipOk ? LV.OWNERSHIP : LV.IDENTITY, now);

  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.VERIFICATION_REVIEWED,
    targetType: 'user',
    targetId: doc.owner,
    meta: { part, decision: status, via: 'documents' },
  });
  const owner = await User.findById(doc.owner)
    .select('name phone email roles verificationLevel')
    .lean();
  const counts = await countListingsByOwner([doc.owner]);
  return adminView(doc, owner, counts.get(doc.owner.toString()));
}
