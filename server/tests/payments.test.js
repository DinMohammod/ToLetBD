import sharp from 'sharp';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { Payment, Unlock } from '../src/modules/payments/payment.model.js';
import { User } from '../src/modules/users/user.model.js';
import { sslcommerzProvider } from '../src/providers/payment/index.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Three bedroom family flat in Kandirpar',
  description: 'Bright corner flat with lift, generator backup and gas line.',
  rent: { amount: 18000, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 3,
    bathrooms: 2,
    size_sqft: 1250,
    furnishing: 'semi_furnished',
    tenant_type: 'family',
  },
};

const PRIVATE = {
  phones: [
    { number: '01755512345', whatsapp: true },
    { number: '01855598765', whatsapp: false },
  ],
  address: 'House 21, Road 4, Kandirpar, Cumilla',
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

async function createLiveListing(ownerTok, adminTok, overrides = {}) {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok)
    .send({ ...BASICS, ...overrides })
    .expect(201);
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), ownerTok)
    .attach('photo', await tinyPhoto(), { filename: 'room.jpg', contentType: 'image/jpeg' })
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

const owner = async (phone = '01712345678') => {
  const o = await signUp(app, { phone, accountType: 'owner' });
  await makeOwnerEligible(o.user.id);
  return o;
};

describe('unlock and payments', () => {
  it('requires authentication and blocks owners from unlocking their own listing', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);

    await request(app).post(`${API}/payments/unlock/${id}`).expect(401);
    // Owner accounts never unlock contact details (their own listing included).
    const res = await auth(request(app).post(`${API}/payments/unlock/${id}`), o.token).expect(403);
    expect(res.body.error.code).toBe('SEEKER_ONLY');
  });

  it('keeps listing locked on pending/failed/cancelled and unlocks permanently on paid success', async () => {
    const o = await owner();
    const renter = await signUp(app, { phone: '01812345678' });
    const other = await signUp(app, { phone: '01912345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);

    // Fail attempt leaves listing locked.
    const failInit = await auth(
      request(app).post(`${API}/payments/unlock/${id}`),
      renter.token,
    ).expect(201);
    expect(failInit.body.gatewayUrl).toContain(`/payments/mock/${failInit.body.payment.tranId}`);
    await auth(
      request(app).post(`${API}/payments/mock/${failInit.body.payment.tranId}/complete`),
      renter.token,
    )
      .send({ outcome: 'failed' })
      .expect(200);
    const stillLocked = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(stillLocked.body.listing.unlocked).toBe(false);
    expect(stillLocked.body.listing.private).toBeUndefined();

    // Success attempt atomically marks paid and grants permanent unlock.
    const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(
      201,
    );
    const done = await auth(
      request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`),
      renter.token,
    )
      .send({ outcome: 'success' })
      .expect(200);
    expect(done.body.status).toBe('paid');

    // Re-running unlock returns alreadyUnlocked (no double charge).
    const again = await auth(
      request(app).post(`${API}/payments/unlock/${id}`),
      renter.token,
    ).expect(200);
    expect(again.body.alreadyUnlocked).toBe(true);

    // Paying renter sees decrypted contacts, exact address, geo pin, and Google Maps link.
    const unlockedView = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(unlockedView.body.listing.unlocked).toBe(true);
    expect(unlockedView.body.listing.private.phones[0].number).toBe('01755512345');
    expect(unlockedView.body.listing.private.address).toBe(PRIVATE.address);
    expect(unlockedView.body.listing.private.geo).toEqual(PRIVATE.geo);
    expect(unlockedView.body.listing.private.googleMapsUrl).toContain('23.4618,91.1806');

    // Other users and guests still cannot see private details.
    const otherView = await auth(request(app).get(`${API}/listings/${id}`), other.token).expect(
      200,
    );
    expect(otherView.body.listing.unlocked).toBe(false);
    expect(otherView.body.listing.private).toBeUndefined();
    const guestView = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(guestView.body.listing.unlocked).toBe(false);
    expect(guestView.body.listing.private).toBeUndefined();

    // /payments/unlocks lists the unlocked property.
    const myUnlocks = await auth(request(app).get(`${API}/payments/unlocks`), renter.token).expect(
      200,
    );
    expect(myUnlocks.body.items).toHaveLength(1);
    expect(myUnlocks.body.items[0].private.address).toBe(PRIVATE.address);

    // Audit records exist and only one Unlock document was created.
    expect(await Unlock.countDocuments({ listing: id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'payment.succeeded' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'listing.unlocked' })).toBe(1);
  });

  it('unlocks immediately when subcategory price is set to 0 BDT', async () => {
    const o = await owner();
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);

    await auth(request(app).patch(`${API}/admin/pricing/apartment`), adminTok)
      .send({ amountBdt: 0, expectedVersion: 1, note: 'Promo free unlock' })
      .expect(200);

    const res = await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(
      200,
    );
    expect(res.body.unlocked).toBe(true);
    const view = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);
    expect(view.body.listing.unlocked).toBe(true);
    expect(view.body.listing.private.phones[0].number).toBe('01755512345');
  });
});

describe('payment callbacks cannot lose a paid unlock', () => {
  afterEach(() => vi.restoreAllMocks());

  const startPayment = async (id, token) =>
    (await auth(request(app).post(`${API}/payments/unlock/${id}`), token).expect(201)).body.payment
      .tranId;
  const callback = (kind, form) =>
    request(app).post(`${API}/payments/sslcommerz/${kind}`).type('form').send(form);

  it('a gateway-confirmed success still unlocks after an unverified cancel callback', async () => {
    const o = await owner();
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);
    const tranId = await startPayment(id, renter.token);

    // Anyone can post to the cancel URL with a tran_id; it carries no proof from the gateway.
    await callback('cancel', { tran_id: tranId }).expect(303);
    expect((await Payment.findOne({ tranId }).lean()).status).toBe('cancelled');

    // The gateway then reports the real, validated payment (IPN): the customer must get the unlock.
    const validate = vi.spyOn(sslcommerzProvider, 'validatePayment').mockResolvedValue(true);
    await callback('ipn', { tran_id: tranId, val_id: 'VAL123' }).expect(200);
    expect(validate).toHaveBeenCalledOnce();
    const paid = await Payment.findOne({ tranId }).lean();
    expect(paid.status).toBe('paid');
    expect(paid.failureReason).toBeUndefined();
    expect(await Unlock.countDocuments({ listing: id })).toBe(1);

    // The browser's success redirect arriving afterwards is idempotent.
    const ok = await callback('success', { tran_id: tranId, val_id: 'VAL123' }).expect(303);
    expect(ok.headers.location).toContain('payment=success');
    expect(await Unlock.countDocuments({ listing: id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'payment.succeeded' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'listing.unlocked' })).toBe(1);

    const view = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);
    expect(view.body.listing.unlocked).toBe(true);
  });

  it('never reports or logs success when no unlock was granted', async () => {
    const o = await owner();
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);

    // A success the gateway does not confirm fails the payment.
    const t1 = await startPayment(id, renter.token);
    vi.spyOn(sslcommerzProvider, 'validatePayment').mockResolvedValue(false);
    const bad = await callback('success', { tran_id: t1, val_id: 'FORGED' }).expect(303);
    expect(bad.headers.location).toContain('payment=failed');

    // An unconfirmed (mock) success on a payment that already failed changes nothing.
    const t2 = await startPayment(id, renter.token);
    const complete = (outcome) =>
      auth(request(app).post(`${API}/payments/mock/${t2}/complete`), renter.token).send({
        outcome,
      });
    await complete('failed').expect(200);
    const again = await complete('success').expect(200);
    expect(again.body.status).toBe('failed');

    expect(await Unlock.countDocuments({ listing: id })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'payment.succeeded' })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'listing.unlocked' })).toBe(0);
    const view = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);
    expect(view.body.listing.unlocked).toBe(false);
  });
});

describe('public listing with an expired or revoked sign-in', () => {
  afterEach(() => vi.useRealTimers());

  it('answers 401 so the client refreshes, instead of quietly showing a paid listing as locked', async () => {
    const o = await owner();
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);
    await auth(request(app).patch(`${API}/admin/pricing/apartment`), adminTok)
      .send({ amountBdt: 0, expectedVersion: 1, note: 'Free for this test' })
      .expect(200);
    await auth(request(app).post(`${API}/payments/unlock/${id}`), renter.token).expect(200);

    // Guests and valid tokens work as before.
    await request(app).get(`${API}/listings/${id}`).expect(200);
    const fresh = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);
    expect(fresh.body.listing.unlocked).toBe(true);

    // 20 minutes later the 15-minute access token has expired.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 20 * 60 * 1000 });
    const expired = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(401);
    expect(expired.body.error.code).toBe('TOKEN_INVALID');
    vi.useRealTimers();

    // A revoked token (password changed, signed out everywhere) gets 401 too.
    await User.updateOne({ phone: '01812345678' }, { $inc: { tokenVersion: 1 } });
    await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(401);
  });
});
