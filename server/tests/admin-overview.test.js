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
  title: 'Admin overview test flat in Kandirpar',
  description: 'Bright corner flat with lift, generator backup and gas line.',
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

describe('admin overview and audit logs (M12)', () => {
  it('blocks non-admins and returns accurate platform metrics and actor names', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner', name: 'Owner Test' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678', name: 'Renter Test' });
    const { token: adminTok } = await adminToken();

    // Non-admins blocked.
    await auth(request(app).get(`${API}/admin/overview`), renter.token).expect(403);
    await auth(request(app).get(`${API}/admin/overview`), o.token).expect(403);

    const id = await createPublishedListing(o.token, adminTok);

    // Paid unlock.
    const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(
      201,
    );
    const unlockAmount = init.body.payment.amountBdt;
    await auth(
      request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`),
      renter.token,
    )
      .send({ outcome: 'success' })
      .expect(200);

    // Pending verification request.
    await auth(request(app).post(`${API}/owner/verifications`), o.token)
      .send({
        targetType: 'listing',
        listingId: id,
        requestedLevel: 'ownership',
        note: 'Holding tax receipt and utility bill ready for verification.',
      })
      .expect(201);

    // Open complaint.
    await auth(request(app).post(`${API}/complaints/listing/${id}`), renter.token)
      .send({
        reason: 'wrong_location',
        details: 'Map pin does not match the described neighborhood.',
      })
      .expect(201);

    const overview = await auth(request(app).get(`${API}/admin/overview`), adminTok).expect(200);
    expect(overview.body.users).toMatchObject({
      total: 3,
      owners: 1,
      agents: 0,
      admins: 1,
      suspended: 0,
    });
    expect(overview.body.listings).toMatchObject({
      total: 1,
      published: 1,
      pendingReview: 0,
      available: 1,
      rented: 0,
      archived: 0,
    });
    expect(overview.body.revenue).toMatchObject({
      paidPayments: 1,
      totalRevenueBdt: unlockAmount,
      totalUnlocks: 1,
    });
    expect(overview.body.moderation).toMatchObject({
      pendingVerifications: 1,
      openComplaints: 1,
      pendingVisits: 0,
    });
    expect(overview.body.recentAudit.length).toBeGreaterThan(0);
    expect(overview.body.recentAudit[0]).toHaveProperty('actorName');

    // Audit log endpoint includes actorName and supports action filtering.
    const auditRes = await auth(
      request(app).get(`${API}/admin/audit-logs?action=complaint.filed&page=1&limit=10`),
      adminTok,
    ).expect(200);
    expect(auditRes.body.total).toBe(1);
    expect(auditRes.body.items[0].actorName).toBe('Renter Test');
    expect(auditRes.body.items[0].action).toBe('complaint.filed');
  });
});
