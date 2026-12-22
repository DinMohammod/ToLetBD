import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { AvailabilityNotification } from '../src/modules/notifications/notification.model.js';
import {
  FIRST_DELAY_MS,
  REMINDER_DELAY_MS,
} from '../src/modules/notifications/notification.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { testOutbox } from '../src/providers/sms/index.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Two bedroom family flat near Kandirpar',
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

async function createAndUnlock(ownerTok, renterTok, adminTok) {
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

  testOutbox.length = 0;
  const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), renterTok).expect(201);
  await auth(
    request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`),
    renterTok,
  )
    .send({ outcome: 'success' })
    .expect(200);
  return id;
}

describe('availability notifications (decision 20)', () => {
  it('schedules one in-app check 2h after unlock (no SMS), reminds once after 24h, and updates listing on answer', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createAndUnlock(o.token, renter.token, adminTok);

    // No SMS sent (decision 20).
    expect(testOutbox).toHaveLength(0);

    // Non-owner blocked.
    await auth(request(app).get(`${API}/owner/notifications`), renter.token).expect(403);

    // Not due yet immediately after unlock.
    const doc = await AvailabilityNotification.findOne({ listing: id }).lean();
    expect(doc).toBeTruthy();
    expect(doc.remindAt.getTime() - doc.notifyAt.getTime()).toBe(REMINDER_DELAY_MS);
    expect(doc.notifyAt.getTime()).toBeGreaterThan(Date.now() + FIRST_DELAY_MS - 60_000);
    const early = await auth(request(app).get(`${API}/owner/notifications`), o.token).expect(200);
    expect(early.body.pendingCount).toBe(0);

    // Move notifyAt into the past -> shows up as first check-in (not reminder).
    await AvailabilityNotification.updateOne(
      { _id: doc._id },
      { $set: { notifyAt: new Date(Date.now() - 60_000) } },
    );
    const first = await auth(request(app).get(`${API}/owner/notifications`), o.token).expect(200);
    expect(first.body.pendingCount).toBe(1);
    expect(first.body.items[0].isReminder).toBe(false);

    // Move remindAt into the past -> shows as reminder (still only 1 record).
    await AvailabilityNotification.updateOne(
      { _id: doc._id },
      { $set: { remindAt: new Date(Date.now() - 10_000) } },
    );
    const reminder = await auth(request(app).get(`${API}/owner/notifications`), o.token).expect(
      200,
    );
    expect(reminder.body.items).toHaveLength(1);
    expect(reminder.body.items[0].isReminder).toBe(true);

    // Answer marks notification answered, updates listing availability, and writes audit log.
    await auth(request(app).post(`${API}/owner/notifications/${doc._id}/answer`), o.token)
      .send({ availability: 'rented' })
      .expect(200);
    const after = await auth(request(app).get(`${API}/owner/notifications`), o.token).expect(200);
    expect(after.body.pendingCount).toBe(0);
    const pub = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(pub.body.listing.availability).toBe('rented');
    expect(await AuditLog.countDocuments({ action: 'listing.availability_updated' })).toBe(1);
  });

  it('auto-resolves pending notifications when owner updates availability directly', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createAndUnlock(o.token, renter.token, adminTok);

    await AvailabilityNotification.updateOne(
      { listing: id },
      { $set: { notifyAt: new Date(Date.now() - 60_000) } },
    );
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o.token)
      .send({ availability: 'under_discussion' })
      .expect(200);
    const res = await auth(request(app).get(`${API}/owner/notifications`), o.token).expect(200);
    expect(res.body.pendingCount).toBe(0);
    expect(res.body.items[0].status).toBe('answered');
    expect(res.body.items[0].answeredAvailability).toBe('under_discussion');
  });
});
