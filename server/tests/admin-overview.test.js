import { VERIFICATION_LEVEL } from '@pp/shared';
import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { VerificationRequest } from '../src/modules/trust/trust.model.js';
import { OwnerVerification } from '../src/modules/verification/ownerVerification.model.js';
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

describe('pending verifications on the admin overview', () => {
  const docRecord = (owner, identity, ownership) =>
    OwnerVerification.create({
      owner,
      identity: {
        status: identity,
        ...(identity !== 'unverified' ? { submittedAt: new Date() } : {}),
      },
      ownership: {
        status: ownership,
        ...(ownership !== 'unverified' ? { submittedAt: new Date() } : {}),
      },
    });
  const request_ = (owner, status) =>
    VerificationRequest.create({
      owner,
      targetType: 'owner',
      requestedLevel: VERIFICATION_LEVEL.SITE_VISIT,
      note: 'Please visit my flat in Kandirpar.',
      status,
    });

  it('counts NID/ownership documents once per owner plus older requests, matching the queue', async () => {
    const { token: adminTok } = await adminToken();
    const a = await signUp(app, { phone: '01711110001', accountType: 'owner' });
    const b = await signUp(app, { phone: '01711110002', accountType: 'owner' });
    const c = await signUp(app, { phone: '01711110003', accountType: 'owner' });
    const d = await signUp(app, { phone: '01711110004', accountType: 'owner' });

    await docRecord(a.user.id, 'pending', 'pending'); // both parts waiting: one card, counted once
    await docRecord(b.user.id, 'approved', 'pending'); // ownership waiting
    await docRecord(c.user.id, 'approved', 'rejected'); // nothing waiting
    await docRecord(d.user.id, 'unverified', 'unverified'); // never sent
    await request_(a.user.id, 'pending'); // same owner as a document card: a separate task
    await request_(c.user.id, 'pending');
    await request_(d.user.id, 'approved');
    await request_(d.user.id, 'rejected');

    const res = await auth(request(app).get(`${API}/admin/overview`), adminTok).expect(200);
    expect(res.body.moderation.pendingVerifications).toBe(4);
    expect(res.body.moderation.pendingVerificationBreakdown).toEqual({
      documents: 2,
      requests: 2,
      owners: 3, // a, b and c
    });

    // The same numbers as the two lists on /admin/verifications.
    const docs = await auth(
      request(app).get(`${API}/admin/verifications?status=pending`),
      adminTok,
    ).expect(200);
    const others = await auth(
      request(app).get(`${API}/admin/trust/verifications?status=pending`),
      adminTok,
    ).expect(200);
    expect(docs.body.items).toHaveLength(2);
    expect(others.body.items).toHaveLength(2);
    expect(docs.body.items.length + others.body.items.length).toBe(
      res.body.moderation.pendingVerifications,
    );
  });

  it('drops an owner from the count once their last waiting part is reviewed', async () => {
    const { token: adminTok } = await adminToken();
    const a = await signUp(app, { phone: '01711110005', accountType: 'owner' });
    const record = await docRecord(a.user.id, 'pending', 'unverified');
    const before = await auth(request(app).get(`${API}/admin/overview`), adminTok).expect(200);
    expect(before.body.moderation.pendingVerifications).toBe(1);

    await OwnerVerification.updateOne(
      { _id: record._id },
      { $set: { 'identity.status': 'approved' } },
    );
    const after = await auth(request(app).get(`${API}/admin/overview`), adminTok).expect(200);
    expect(after.body.moderation.pendingVerifications).toBe(0);
    expect(after.body.moderation.pendingVerificationBreakdown).toEqual({
      documents: 0,
      requests: 0,
      owners: 0,
    });
  });
});
