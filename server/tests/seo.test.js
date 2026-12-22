import sharp from 'sharp';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetEnvCache } from '../src/config/env.js';
import { Listing } from '../src/modules/listings/listing.model.js';
import { clearShareMetaCache } from '../src/modules/seo/shareMeta.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { Subcategory } from '../src/modules/catalog/catalog.model.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Sitemap test flat in Kandirpar',
  description: 'Bright flat with lift, generator backup and gas line.',
  rent: { amount: 15000, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1100,
    furnishing: 'semi_furnished',
    tenant_type: 'family',
  },
};
const PRIVATE = {
  phones: [
    { number: '01755512345', whatsapp: true },
    { number: '01855598765', whatsapp: false },
  ],
  address: 'House 12, Road 3, Kandirpar, Cumilla',
  geo: { lat: 23.4618, lng: 91.1806 },
};
const photo = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#0f766e' } })
    .jpeg()
    .toBuffer();

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
});

async function liveListing(ownerTok, adminTok, title) {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok)
    .send({ ...BASICS, title })
    .expect(201);
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), ownerTok)
    .attach('photo', await photo(), { filename: 'a.jpg', contentType: 'image/jpeg' })
    .expect(201);
  await auth(request(app).put(`${API}/owner/listings/${id}/private`), ownerTok)
    .send(PRIVATE)
    .expect(200);
  const sub = await auth(request(app).post(`${API}/owner/listings/${id}/submit`), ownerTok).expect(
    200,
  );
  await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
    .send({ revision: sub.body.listing.revision })
    .expect(200);
  return id;
}

describe('sitemap.xml', () => {
  it('lists public pages, active property types and live listings, nothing private', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const { token: adminTok } = await adminToken();
    const live = await liveListing(o.token, adminTok, 'Sitemap test flat one');
    const rented = await liveListing(o.token, adminTok, 'Sitemap test flat two');
    await auth(request(app).patch(`${API}/owner/listings/${rented}/availability`), o.token)
      .send({ availability: 'rented' })
      .expect(200);
    await Subcategory.updateOne({ key: 'warehouse' }, { $set: { active: false } });

    const res = await request(app).get('/sitemap.xml').expect(200);
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    const xml = res.text;
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    for (const path of ['/', '/listings', '/categories', '/subscriptions', '/help']) {
      expect(xml).toContain(`<loc>http://localhost:5173${path}</loc>`);
    }
    expect(xml).toContain('<loc>http://localhost:5173/categories/apartment</loc>');
    expect(xml).not.toContain('/categories/warehouse');
    expect(xml).toContain(`<loc>http://localhost:5173/listings/${live}</loc>`);
    expect(xml).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    // Rented listings are out of search, so out of the sitemap too.
    expect(xml).not.toContain(rented);
    // Only URLs: no titles, contact details or addresses.
    expect(xml).not.toMatch(/01755512345|House 12|Sitemap test flat/);
    // Private areas are never listed.
    expect(xml).not.toMatch(/\/(admin|owner|dashboard|account)\b/);
  });
});

describe('share-link previews (web app served by the API server)', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'tolet-dist-'));
  const sourceIndex = fs.readFileSync(
    path.resolve(import.meta.dirname, '../../client/index.html'),
    'utf8',
  );
  let site;

  beforeAll(() => {
    fs.writeFileSync(path.join(dist, 'index.html'), sourceIndex);
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
    process.env.CLIENT_DIST_DIR = dist;
    resetEnvCache();
  });
  afterAll(() => {
    delete process.env.CLIENT_DIST_DIR;
    resetEnvCache();
    fs.rmSync(dist, { recursive: true, force: true });
  });
  beforeEach(() => {
    clearShareMetaCache();
    site = makeApp();
  });

  const count = (html, re) => (html.match(re) ?? []).length;
  const page = async (p) =>
    (await request(site).get(p).set('Accept', 'text/html').expect(200)).text;

  it("writes a live listing's title, area, description and photo into the page", async () => {
    const o = await signUp(site, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const { token: adminTok } = await adminToken();
    app = site;
    const id = await liveListing(o.token, adminTok, 'Share preview flat');

    const res = await request(site).get(`/listings/${id}`).set('Accept', 'text/html').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    const html = res.text;
    expect(html).toContain(
      '<title>Share preview flat – Kandirpar, Cumilla Adarsha Sadar, Cumilla | ToLetBD</title>',
    );
    expect(html).toMatch(
      /<meta property="og:description" content="৳15,000 per month · Apartment \/ Flat · Kandirpar[^"]*Bright flat with lift/,
    );
    expect(html).toMatch(
      /<meta property="og:image" content="http:\/\/localhost:5173\/api\/v1\/media\/listings\/[^"]+\.webp"/,
    );
    expect(html).toContain(
      `<meta property="og:url" content="http://localhost:5173/listings/${id}" />`,
    );
    expect(html).toContain(`<link rel="canonical" href="http://localhost:5173/listings/${id}" />`);
    expect(html).toContain('<meta property="og:type" content="article" />');
    // The defaults were replaced, not duplicated, and the app still loads.
    expect(count(html, /<title>/g)).toBe(1);
    expect(count(html, /property="og:title"/g)).toBe(1);
    expect(count(html, /name="description"/g)).toBe(1);
    expect(html).toContain('<div id="root"></div>');
    // Public information only.
    expect(html).not.toMatch(/01755512345|01855598765|House 12/);

    // Text from owners is escaped, so it can't break out of the tags.
    await Listing.updateOne({ _id: id }, { title: 'Flat "><script>alert(1)</script>' });
    clearShareMetaCache();
    const evil = await page(`/listings/${id}`);
    expect(evil).not.toContain('<script>alert(1)');
    expect(evil).toContain('Flat &quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');

    // Rented: the page keeps the default tags.
    await Listing.updateOne({ _id: id }, { availability: 'rented' });
    clearShareMetaCache();
    expect(await page(`/listings/${id}`)).toBe(sourceIndex);
  });

  it('describes property-type pages, and keeps the defaults everywhere else', async () => {
    const html = await page('/categories/apartment');
    expect(html).toContain('<title>Apartment / Flat | ToLetBD</title>');
    expect(html).toContain(
      '<meta property="og:image" content="http://localhost:5173/og-image.png" />',
    );
    for (const p of [
      '/',
      '/listings',
      '/categories/nope',
      '/listings/not-an-id',
      '/listings/6b2a9acee399c3b8c8f9eb7e',
      '/owner/listings',
    ]) {
      expect(await page(p)).toBe(sourceIndex);
    }
  });

  it('serves build files and leaves the API and sitemap alone', async () => {
    const asset = await request(site).get('/assets/app-abc123.js').expect(200);
    expect(asset.headers['cache-control']).toMatch(/max-age=31536000/);
    expect(asset.headers['cache-control']).toMatch(/immutable/);
    const api = await request(site)
      .get('/api/v1/nothing-here')
      .set('Accept', 'text/html')
      .expect(404);
    expect(api.headers['content-type']).toMatch(/json/);
    const map = await request(site).get('/sitemap.xml').set('Accept', 'text/html').expect(200);
    expect(map.headers['content-type']).toMatch(/xml/);
    // Not a page request (no HTML wanted): no app shell.
    await request(site).get('/listings').set('Accept', 'application/json').expect(404);
  });
});
