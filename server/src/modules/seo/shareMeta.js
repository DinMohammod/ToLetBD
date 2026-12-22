import mongoose from 'mongoose';
import { AVAILABILITY, LISTING_STATUS, PRICE_UNITS } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { visibleSubcategoryKeys } from '../listings/listing.service.js';
import { describeLocation } from '../locations/location.service.js';

/**
 * Share-link previews. Facebook, WhatsApp and most link previewers read only the HTML the server
 * sends and never run the app's JavaScript, so for listing and property-type pages the server
 * writes that page's title, description and image into index.html before sending it. The app then
 * takes over as usual (client/src/lib/meta.js keeps the tags right while people browse).
 * Only public information is used: never contact details or the exact address.
 */

const SITE_NAME = 'ToLetBD';
const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map(); // path -> { meta, at }

const escapeHtml = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const clip = (s, max) => {
  const text = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

const en = (label) => label?.en || label?.bn || '';
const base = () => getEnv().APP_URL.replace(/\/$/, '');
const absolute = (url) => (url ? new URL(url, `${base()}/`).href : undefined);

/** "Kandirpar, Cumilla Adarsha Sadar, Cumilla" (area first, division left out, like the app). */
async function placeName(locationKey) {
  const path = await describeLocation(locationKey);
  return path
    .slice(1)
    .reverse()
    .map((p) => en(p.name))
    .filter(Boolean)
    .join(', ');
}

const formatRent = (rent) =>
  rent?.amount
    ? `৳${Number(rent.amount).toLocaleString('en-IN')} ${en(PRICE_UNITS[rent.unit]) || ''}`.trim()
    : '';

/** Meta for /listings/:id, or null (missing, not live, hidden type or rented: default tags). */
async function listingMeta(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  const l = await Listing.findOne({
    _id: new mongoose.Types.ObjectId(id),
    status: LISTING_STATUS.PUBLISHED,
  })
    .select('title description rent subcategoryKey location photos availability')
    .lean();
  if (!l || l.availability === AVAILABILITY.RENTED) return null;
  if (!(await visibleSubcategoryKeys()).includes(l.subcategoryKey)) return null;
  const [sub, place] = await Promise.all([
    Subcategory.findOne({ key: l.subcategoryKey }).select('name').lean(),
    placeName(l.location?.key),
  ]);
  const facts = [formatRent(l.rent), en(sub?.name), place].filter(Boolean).join(' · ');
  return {
    title: place ? `${l.title} – ${place}` : l.title,
    description: clip(`${facts}. ${l.description ?? ''}`, 160),
    image: absolute(l.photos?.[0]?.url),
    url: `${base()}/listings/${id}`,
    type: 'article',
  };
}

/** Meta for /categories/:key, or null for an unknown or switched-off type. */
async function categoryMeta(key) {
  if (!/^[a-z0-9_]{1,60}$/.test(key)) return null;
  if (!(await visibleSubcategoryKeys()).includes(key)) return null;
  const sub = await Subcategory.findOne({ key }).select('name').lean();
  if (!sub) return null;
  const name = en(sub.name);
  return {
    title: name,
    description: `${name} for rent across Bangladesh. Browse verified listings for free on ToLetBD and unlock the owner's contact when you are ready.`,
    url: `${base()}/categories/${key}`,
    type: 'website',
  };
}

/** The page meta for a path, or null when the default tags in index.html should stay. */
export async function metaForPath(pathname) {
  const listing = /^\/listings\/([^/]+)\/?$/.exec(pathname);
  const category = /^\/categories\/([^/]+)\/?$/.exec(pathname);
  if (!listing && !category) return null;

  const hit = cache.get(pathname);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.meta;
  let meta = null;
  try {
    meta = listing ? await listingMeta(listing[1]) : await categoryMeta(category[1]);
  } catch (err) {
    // A failed lookup must never break the page: send the default tags instead.
    logger.warn({ err, pathname }, 'Share meta lookup failed');
    return null;
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(pathname, { meta, at: Date.now() });
  return meta;
}

/** Test helper. */
export const clearShareMetaCache = () => cache.clear();

// Tags the page meta replaces (the defaults written in client/index.html).
const REPLACED_TAGS =
  /<meta\b[^>]*?\b(?:name|property)="(?:description|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/g;

/** Writes the page's title, description, canonical, Open Graph and Twitter tags into the HTML. */
export function injectMeta(html, meta) {
  if (!meta) return html;
  const title = `${meta.title} | ${SITE_NAME}`;
  const image = meta.image || absolute('/og-image.png');
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.url)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
  ].join('\n    ');
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/, '')
    .replace(REPLACED_TAGS, '')
    .replace(/<link rel="canonical"[^>]*>\s*/, '')
    .replace('</head>', `    ${tags}\n  </head>`);
}
