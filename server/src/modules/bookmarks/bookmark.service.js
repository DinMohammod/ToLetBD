import mongoose from 'mongoose';
import { LISTING_STATUS } from '@pp/shared';
import { notFound } from '../../lib/errors.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { describeLocation } from '../locations/location.service.js';
import { Bookmark } from './bookmark.model.js';

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const inList = (values) => mongoose.trusted({ $in: values });

async function visibleSubcategoryKeys() {
  const cats = await Category.find({ active: true }).select('key').lean();
  const subs = await Subcategory.find({ active: true, categoryKey: inList(cats.map((c) => c.key)) })
    .select('key')
    .lean();
  return subs.map((s) => s.key);
}

export async function addBookmark(user, listingId) {
  const _id = oid(listingId);
  const listing = _id && (await Listing.findOne({ _id, status: LISTING_STATUS.PUBLISHED }).lean());
  if (!listing || !(await visibleSubcategoryKeys()).includes(listing.subcategoryKey)) {
    throw notFound('Listing not found');
  }
  const doc = await Bookmark.findOneAndUpdate(
    { user: user._id, listing: listing._id },
    { $setOnInsert: { user: user._id, listing: listing._id } },
    { upsert: true, new: true },
  ).lean();
  return { listingId: listing._id.toString(), savedAt: doc.createdAt };
}

export async function removeBookmark(user, listingId) {
  const _id = oid(listingId);
  if (!_id) return;
  await Bookmark.deleteOne({ user: user._id, listing: _id });
}

export async function listMyBookmarks(user) {
  const rows = await Bookmark.find({ user: user._id }).sort({ createdAt: -1 }).limit(100).lean();
  if (!rows.length) return [];

  const visible = await visibleSubcategoryKeys();
  const listings = await Listing.find({
    _id: inList(rows.map((r) => r.listing)),
    status: LISTING_STATUS.PUBLISHED,
    subcategoryKey: inList(visible),
  })
    .select('title rent availability subcategoryKey location photos verificationLevel')
    .lean();
  if (!listings.length) return [];

  const subs = await Subcategory.find({
    key: inList([...new Set(listings.map((l) => l.subcategoryKey))]),
  }).lean();
  const subMap = new Map(subs.map((s) => [s.key, s]));
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));

  const items = [];
  for (const b of rows) {
    const l = listingMap.get(b.listing.toString());
    if (!l) continue;
    const sub = subMap.get(l.subcategoryKey);
    const cover = l.photos?.[0] ? { url: l.photos[0].url, thumbUrl: l.photos[0].thumbUrl } : null;
    items.push({
      id: b._id.toString(),
      listingId: l._id.toString(),
      savedAt: b.createdAt,
      title: l.title || 'Untitled listing',
      rent: l.rent,
      availability: l.availability,
      subcategory: sub ? { key: sub.key, name: sub.name } : { key: l.subcategoryKey },
      location: await describeLocation(l.location?.key),
      cover,
      verified: Boolean(l.verificationLevel && l.verificationLevel !== 'none'),
    });
  }
  return items;
}
