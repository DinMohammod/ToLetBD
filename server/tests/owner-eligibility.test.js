import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { adminToken, makeApp, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Owner contact test flat in Kandirpar',
  description: 'Spacious family flat with lift, generator backup and gas line.',
  rent: { amount: 17000, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1150,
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

describe('owner contact numbers and listing creation eligibility', () => {
  it('blocks listing creation until Normal Phone, WhatsApp Phone, and Admin-approved Owner Verification are complete, and reveals both numbers only after unlock', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();

    // 1. Fresh owner missing both numbers and verification.
    const e1 = await auth(request(app).get(`${API}/owner/listings/eligibility`), o.token).expect(
      200,
    );
    expect(e1.body).toMatchObject({
      eligible: false,
      hasContactPhone: false,
      hasWhatsappPhone: false,
      verificationStatus: 'not_submitted',
      missing: ['contactPhone', 'whatsappPhone', 'ownerVerification'],
    });
    await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send({ subcategoryKey: 'apartment' })
      .expect(403);

    // 2. Invalid BD phone rejected.
    await auth(request(app).patch(`${API}/users/me/contact`), o.token)
      .send({ contactPhone: '12345', whatsappPhone: '01811223344' })
      .expect(400);

    // 3. Valid numbers (+8801... normalizes to 01...).
    const savedContact = await auth(request(app).patch(`${API}/users/me/contact`), o.token)
      .send({ contactPhone: '+8801722334455', whatsappPhone: '01922334455' })
      .expect(200);
    expect(savedContact.body.user.contactPhone).toBe('01722334455');
    expect(savedContact.body.user.whatsappPhone).toBe('01922334455');

    // Still blocked until Owner Verification is approved.
    const e2 = await auth(request(app).get(`${API}/owner/listings/eligibility`), o.token).expect(
      200,
    );
    expect(e2.body).toMatchObject({
      eligible: false,
      hasContactPhone: true,
      hasWhatsappPhone: true,
      verificationStatus: 'not_submitted',
      missing: ['ownerVerification'],
    });
    await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send({ subcategoryKey: 'apartment' })
      .expect(403);

    // 4. Submit owner verification -> status becomes pending (still blocked).
    const vr = await auth(request(app).post(`${API}/owner/verifications`), o.token)
      .send({
        targetType: 'owner',
        requestedLevel: 'identity',
        note: 'NID front and back ready for verification review.',
      })
      .expect(201);
    const e3 = await auth(request(app).get(`${API}/owner/listings/eligibility`), o.token).expect(
      200,
    );
    expect(e3.body.verificationStatus).toBe('pending');
    await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send({ subcategoryKey: 'apartment' })
      .expect(403);

    // 5. Admin approves verification -> now eligible!
    await auth(
      request(app).post(`${API}/admin/trust/verifications/${vr.body.verification.id}/review`),
      adminTok,
    )
      .send({ action: 'approve', note: 'Owner verified.' })
      .expect(200);

    const e4 = await auth(request(app).get(`${API}/owner/listings/eligibility`), o.token).expect(
      200,
    );
    expect(e4.body).toMatchObject({
      eligible: true,
      hasContactPhone: true,
      hasWhatsappPhone: true,
      verificationStatus: 'approved',
      missing: [],
    });

    // 6. Owner can now create, complete, submit, and publish a listing.
    const created = await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send(BASICS)
      .expect(201);
    const id = created.body.listing.id;
    await auth(request(app).post(`${API}/owner/listings/${id}/photos`), o.token)
      .attach('photo', await tinyPhoto(), { filename: 'flat.jpg', contentType: 'image/jpeg' })
      .expect(201);
    await auth(request(app).put(`${API}/owner/listings/${id}/private`), o.token)
      .send(PRIVATE)
      .expect(200);
    const sub = await auth(request(app).post(`${API}/owner/listings/${id}/submit`), o.token).expect(
      200,
    );
    await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
      .send({ revision: sub.body.listing.revision })
      .expect(200);

    // 7. Public listing hides both contactPhone and whatsappPhone before unlock.
    const anon = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(JSON.stringify(anon.body)).not.toContain('01722334455');
    expect(JSON.stringify(anon.body)).not.toContain('01922334455');

    const lockedRenter = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(JSON.stringify(lockedRenter.body)).not.toContain('01722334455');
    expect(JSON.stringify(lockedRenter.body)).not.toContain('01922334455');

    // 8. After unlock, both owner numbers are revealed in listing.private.ownerContact.
    const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(
      201,
    );
    await auth(
      request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`),
      renter.token,
    )
      .send({ outcome: 'success' })
      .expect(200);

    const unlocked = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(unlocked.body.listing.private.ownerContact).toEqual({
      contactPhone: '01722334455',
      whatsappPhone: '01922334455',
    });
  });

  it('controls listing visibility across available, under_discussion, and rented with owner/admin protection', async () => {
    const o1 = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const o2 = await signUp(app, { phone: '01912345678', accountType: 'owner' });
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();

    // Make o1 eligible and publish a listing.
    await auth(request(app).patch(`${API}/users/me/contact`), o1.token)
      .send({ contactPhone: '01712345678', whatsappPhone: '01712345678' })
      .expect(200);
    const vr = await auth(request(app).post(`${API}/owner/verifications`), o1.token)
      .send({
        targetType: 'owner',
        requestedLevel: 'identity',
        note: 'Owner verification documents ready for review.',
      })
      .expect(201);
    await auth(
      request(app).post(`${API}/admin/trust/verifications/${vr.body.verification.id}/review`),
      adminTok,
    )
      .send({ action: 'approve', note: 'Verified.' })
      .expect(200);

    const created = await auth(request(app).post(`${API}/owner/listings`), o1.token)
      .send(BASICS)
      .expect(201);
    const id = created.body.listing.id;
    await auth(request(app).post(`${API}/owner/listings/${id}/photos`), o1.token)
      .attach('photo', await tinyPhoto(), { filename: 'flat.jpg', contentType: 'image/jpeg' })
      .expect(201);
    await auth(request(app).put(`${API}/owner/listings/${id}/private`), o1.token)
      .send(PRIVATE)
      .expect(200);
    const sub = await auth(
      request(app).post(`${API}/owner/listings/${id}/submit`),
      o1.token,
    ).expect(200);
    await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
      .send({ revision: sub.body.listing.revision })
      .expect(200);

    // Other owner and renter cannot change status.
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o2.token)
      .send({ availability: 'rented' })
      .expect(404);
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), renter.token)
      .send({ availability: 'rented' })
      .expect(403);

    // Under Discussion stays publicly visible with badge value.
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o1.token)
      .send({ availability: 'under_discussion' })
      .expect(200);
    let pubList = await request(app).get(`${API}/listings`).expect(200);
    expect(pubList.body.items.find((x) => x.id === id)?.availability).toBe('under_discussion');

    // Rented hides listing from public search/browse.
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o1.token)
      .send({ availability: 'rented' })
      .expect(200);
    pubList = await request(app).get(`${API}/listings`).expect(200);
    expect(pubList.body.items.find((x) => x.id === id)).toBeUndefined();

    // Admin can reactivate back to Available.
    await auth(request(app).patch(`${API}/admin/listings/${id}/availability`), adminTok)
      .send({ availability: 'available' })
      .expect(200);
    pubList = await request(app).get(`${API}/listings`).expect(200);
    expect(pubList.body.items.find((x) => x.id === id)?.availability).toBe('available');
  });
});
