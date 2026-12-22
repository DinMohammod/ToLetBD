import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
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
