import { locationDepth, locationType } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Location } from './location.model.js';
import { flattenLocations } from './bangladesh.js';

/** Adds built-in locations that are missing. Never overwrites admin edits. */
export async function ensureLocationsSeeded() {
  const rows = flattenLocations();
  const res = await Location.bulkWrite(
    rows.map((r) => ({
      updateOne: {
        filter: { key: r.key },
        update: { $setOnInsert: { ...r, depth: locationDepth(r.key), active: true } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  if (res.upsertedCount)
    logger.info({ added: res.upsertedCount }, 'Locations: added built-in places');
  invalidateLocationCache();
  return res.upsertedCount;
}

// Locations are few (hundreds) and read on every listing view, so they are cached in memory.
// With several server processes an admin edit shows up elsewhere within CACHE_MS.
const CACHE_MS = 60_000;
let cache = null;

export function invalidateLocationCache() {
  cache = null;
}

async function allLocations() {
  if (cache && cache.at > Date.now() - CACHE_MS) return cache.map;
  const rows = await Location.find().lean();
  cache = { at: Date.now(), map: new Map(rows.map((r) => [r.key, r])) };
  return cache.map;
}

const ancestorsOf = (key) => {
  const parts = key.split('.');
  return parts.map((_, i) => parts.slice(0, i + 1).join('.'));
};

const view = (r, { admin }) => ({
  key: r.key,
  type: locationType(r.key),
  name: r.name,
  ...(admin ? { active: r.active } : {}),
});

/** Children of a place (or the divisions when parentKey is empty). Public: active only. */
export async function listChildren(parentKey, { admin = false } = {}) {
  const map = await allLocations();
  if (parentKey && !map.has(parentKey)) throw notFound('Location not found');
  return [...map.values()]
    .filter((r) => r.parentKey === (parentKey || null) && (admin || r.active))
    .sort((a, b) => a.order - b.order || a.name.en.localeCompare(b.name.en))
    .map((r) => view(r, { admin }));
}

/**
 * Checks the place an owner picked for a listing and returns { key, path }.
 * At least a district is needed; where a district has upazilas, one of them must be picked.
 */
export async function resolveListingLocation(key) {
  const map = await allLocations();
  const path = ancestorsOf(key);
  const rows = path.map((k) => map.get(k));
  if (rows.some((r) => !r || !r.active))
    throw badRequest('Pick a place from the list', [
      { path: 'locationKey', message: 'Pick a place from the list' },
    ]);
  if (path.length < 2) {
    throw badRequest('Pick the district', [{ path: 'locationKey', message: 'Pick the district' }]);
  }
  if (path.length === 2 && [...map.values()].some((r) => r.parentKey === key && r.active)) {
    throw badRequest('Pick the upazila', [{ path: 'locationKey', message: 'Pick the upazila' }]);
  }
  return { key, path };
}

/** Names of a place and its ancestors, for showing on a listing: [{ key, type, name }]. */
export async function describeLocation(key) {
  if (!key) return [];
  const map = await allLocations();
  return ancestorsOf(key)
    .map((k) => map.get(k))
    .filter(Boolean)
    .map((r) => view(r, { admin: false }));
}

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

export async function createLocation({ parentKey, name }, req) {
  const map = await allLocations();
  if (!map.has(parentKey)) throw notFound('Parent location not found');
  const seg = slug(name.en);
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(seg)) {
    throw badRequest('Use an English name that starts with a letter', [
      { path: 'name.en', message: 'Use an English name that starts with a letter' },
    ]);
  }
  const key = `${parentKey}.${seg}`;
  if (map.has(key)) throw conflict('This place already exists');
  const siblings = [...map.values()].filter((r) => r.parentKey === parentKey).length;
  const doc = await Location.create({
    key,
    parentKey,
    depth: locationDepth(key),
    name,
    order: siblings,
  }).catch((err) => {
    if (err?.code === 11000) throw conflict('This place already exists');
    throw err;
  });
  invalidateLocationCache();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.LOCATION_CREATED,
    targetType: 'location',
    targetId: key,
    meta: { name },
  });
  return view(doc.toObject(), { admin: true });
}

export async function updateLocation(key, patch, req) {
  const doc = await Location.findOneAndUpdate(
    { key },
    { $set: patch },
    { returnDocument: 'after' },
  );
  if (!doc) throw notFound('Location not found');
  invalidateLocationCache();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.LOCATION_UPDATED,
    targetType: 'location',
    targetId: key,
    meta: patch,
  });
  return view(doc.toObject(), { admin: true });
}
