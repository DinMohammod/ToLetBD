import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Analytics test flat in Kandirpar',
  description: 'Bright corner flat with lift, generator backup and gas line.',
  rent: { amount: 15500, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1120,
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

const tinyPhoto = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#0f766e' } })
    .jpeg()
    .toBuffer();

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
});

async function createPublishedListing(ownerTok, adminTok) {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok)
    .send(BASICS)
    .expect(201);
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), ownerTok)
    .attach('photo', await tinyPhoto(), { filename: 'flat.jpg', contentType: 'image/jpeg' })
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

describe('bookmarks (M10) and owner analytics (M11)', () => {
  it('supports saving, idempotent re-saving, listing bookmarked flag, and removing bookmarks', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createPublishedListing(o.token, adminTok);

    // Guests cannot access bookmarks.
    await request(app).get(`${API}/bookmarks`).expect(401);
    await request(app).post(`${API}/bookmarks/${id}`).expect(401);

    // Invalid or nonexistent listing returns 404.
    await auth(request(app).post(`${API}/bookmarks/000000000000000000000000`), renter.token).expect(
      404,
    );

    // Unpublished draft cannot be bookmarked.
    const draft = await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send(BASICS)
      .expect(201);
    await auth(request(app).post(`${API}/bookmarks/${draft.body.listing.id}`), renter.token).expect(
      404,
    );

    // Save published listing (idempotent).
    await auth(request(app).post(`${API}/bookmarks/${id}`), renter.token).expect(201);
    await auth(request(app).post(`${API}/bookmarks/${id}`), renter.token).expect(201);

    const listRes = await auth(request(app).get(`${API}/bookmarks`), renter.token).expect(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].listingId).toBe(id);

    // Public detail reflects bookmarked flag per user.
    const guestDetail = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(guestDetail.body.listing.bookmarked).toBe(false);
    const renterDetail = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(renterDetail.body.listing.bookmarked).toBe(true);

    // Remove bookmark.
    await auth(request(app).delete(`${API}/bookmarks/${id}`), renter.token).expect(204);
    const emptyRes = await auth(request(app).get(`${API}/bookmarks`), renter.token).expect(200);
    expect(emptyRes.body.items).toHaveLength(0);
  });

  it('tracks views excluding owner, unlocks, visits, and saves in owner analytics', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createPublishedListing(o.token, adminTok);

    // Non-owners cannot access owner analytics.
    await auth(request(app).get(`${API}/owner/analytics`), renter.token).expect(403);

    // Owner viewing own listing does NOT increment viewCount.
    await auth(request(app).get(`${API}/listings/${id}`), o.token).expect(200);

    // Guest and renter views DO increment viewCount.
    await request(app).get(`${API}/listings/${id}`).expect(200);
    await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);

    // Bookmark, visit request, and paid unlock.
    await auth(request(app).post(`${API}/bookmarks/${id}`), renter.token).expect(201);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await auth(request(app).post(`${API}/visits/listing/${id}`), renter.token)
      .send({
        preferredDate: tomorrow,
        timeSlot: 'afternoon',
        note: 'Looking forward to visiting.',
      })
      .expect(201);
    const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(
      201,
    );
    await auth(
      request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`),
      renter.token,
    )
      .send({ outcome: 'success' })
      .expect(200);

    const res = await auth(request(app).get(`${API}/owner/analytics`), o.token).expect(200);
    expect(res.body.summary).toMatchObject({
      totalListings: 1,
      publishedListings: 1,
      availableListings: 1,
      rentedListings: 0,
      totalViews: 2,
      totalUnlocks: 1,
      totalVisits: 1,
      pendingVisits: 1,
      totalSaves: 1,
    });
    expect(res.body.listings[0]).toMatchObject({
      id,
      views: 2,
      unlocks: 1,
      visits: 1,
      pendingVisits: 1,
      saves: 1,
    });
  });
});
