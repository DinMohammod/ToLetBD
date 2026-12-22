import { Router } from 'express';
import mongoose from 'mongoose';
import { AVAILABILITY, LISTING_STATUS } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { Listing } from '../listings/listing.model.js';
import { visibleSubcategoryKeys } from '../listings/listing.service.js';

/** Sitemaps may hold 50,000 URLs; stay well under it. */
const MAX_LISTINGS = 45_000;

/** Public pages that search engines should know about. */
const STATIC_PAGES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/listings', changefreq: 'hourly', priority: '0.9' },
  { path: '/categories', changefreq: 'weekly', priority: '0.7' },
  { path: '/subscriptions', changefreq: 'monthly', priority: '0.5' },
  { path: '/help', changefreq: 'monthly', priority: '0.4' },
];

const xmlEscape = (s) =>
  String(s).replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c],
  );

const urlEntry = ({ loc, lastmod, changefreq, priority }) =>
  [
    '  <url>',
    `    <loc>${xmlEscape(loc)}</loc>`,
    lastmod ? `    <lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : '',
    changefreq ? `    <changefreq>${changefreq}</changefreq>` : '',
    priority ? `    <priority>${priority}</priority>` : '',
    '  </url>',
  ]
    .filter(Boolean)
    .join('\n');

/**
 * The site map: public pages, property-type pages and every listing a visitor can find in search
 * (published, type switched on, not rented). Only public URLs; nothing private is listed.
 */
export async function buildSitemap() {
  const base = getEnv().APP_URL.replace(/\/$/, '');
  const visible = await visibleSubcategoryKeys();
  const listings = await Listing.find({
    status: LISTING_STATUS.PUBLISHED,
    subcategoryKey: mongoose.trusted({ $in: visible }),
    availability: mongoose.trusted({ $ne: AVAILABILITY.RENTED }),
  })
    .select('_id updatedAt publishedAt')
    .sort({ publishedAt: -1 })
    .limit(MAX_LISTINGS)
    .lean();

  const entries = [
    ...STATIC_PAGES.map((p) => urlEntry({ ...p, loc: `${base}${p.path === '/' ? '/' : p.path}` })),
    ...visible.map((key) =>
      urlEntry({ loc: `${base}/categories/${key}`, changefreq: 'weekly', priority: '0.6' }),
    ),
    ...listings.map((l) =>
      urlEntry({
        loc: `${base}/listings/${l._id}`,
        lastmod: l.updatedAt ?? l.publishedAt,
        changefreq: 'weekly',
        priority: '0.8',
      }),
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

/** Mounted at /sitemap.xml (site root, where crawlers look for it). */
export const sitemapRouter = Router();
sitemapRouter.get('/', async (_req, res) => {
  res.set('Content-Type', 'application/xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(await buildSitemap());
});
