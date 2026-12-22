import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const futureDate = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 3);
  return d.toISOString().slice(0, 10);
};

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Two bedroom family flat near Kandirpar',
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

const tinyPhoto = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#0f766e' } })
    .jpeg()
    .toBuffer();

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
});

async function createLiveListing(ownerTok, adminTok) {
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

describe('visit requests', () => {
  it('enforces auth, own-listing, rented-listing and contact-leak protections', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);
    const preferredDate = futureDate();

    // Guest blocked.
    await request(app)
      .post(`${API}/visits/listing/${id}`)
      .send({ preferredDate, timeSlot: 'afternoon' })
      .expect(401);

    // Owner cannot visit own listing.
    await auth(request(app).post(`${API}/visits/listing/${id}`), o.token)
      .send({ preferredDate, timeSlot: 'afternoon' })
      .expect(400);

    // Phone number in note is blocked.
    await auth(request(app).post(`${API}/visits/listing/${id}`), renter.token)
      .send({ preferredDate, timeSlot: 'afternoon', note: 'Call me on 01812345678' })
      .expect(400);

    // Rented listing blocks new visit requests.
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o.token)
      .send({ availability: 'rented' })
      .expect(200);
    await auth(request(app).post(`${API}/visits/listing/${id}`), renter.token)
      .send({ preferredDate, timeSlot: 'morning' })
      .expect(400);
  });

  it('supports request, duplicate prevention, approve/complete, decline with reason, and cancel without leaking contacts', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const r1 = await signUp(app, { phone: '01812345678', name: 'Renter One' });
    const r2 = await signUp(app, { phone: '01912345678', name: 'Renter Two' });
    const { token: adminTok } = await adminToken();
    const id = await createLiveListing(o.token, adminTok);
    const preferredDate = futureDate();

    // Renter 1 creates visit request.
    const req1 = await auth(request(app).post(`${API}/visits/listing/${id}`), r1.token)
      .send({ preferredDate, timeSlot: 'afternoon', note: 'Would like to view with family.' })
      .expect(201);
    const v1 = req1.body.visit.id;
    expect(req1.body.visit.status).toBe('pending');
    expect(JSON.stringify(req1.body)).not.toMatch(/01755512345|House 12/);

    // Duplicate active request blocked.
    await auth(request(app).post(`${API}/visits/listing/${id}`), r1.token)
      .send({ preferredDate, timeSlot: 'evening' })
      .expect(409);

    // Owner sees incoming request without renter phone number.
    const ownerList = await auth(
      request(app).get(`${API}/owner/visits?status=pending`),
      o.token,
    ).expect(200);
    expect(ownerList.body.items).toHaveLength(1);
    expect(ownerList.body.items[0].renter.name).toBe('Renter One');
    expect(JSON.stringify(ownerList.body)).not.toContain('01812345678');

    // Owner approves then marks completed.
    await auth(request(app).post(`${API}/owner/visits/${v1}/respond`), o.token)
      .send({ action: 'approve', responseNote: 'See you in the afternoon.' })
      .expect(200);
    const done = await auth(request(app).post(`${API}/owner/visits/${v1}/respond`), o.token)
      .send({ action: 'complete' })
      .expect(200);
    expect(done.body.visit.status).toBe('completed');

    // Renter 2 requests -> owner decline requires reason and blocks phone numbers.
    const req2 = await auth(request(app).post(`${API}/visits/listing/${id}`), r2.token)
      .send({ preferredDate, timeSlot: 'morning' })
      .expect(201);
    const v2 = req2.body.visit.id;
    await auth(request(app).post(`${API}/owner/visits/${v2}/respond`), o.token)
      .send({ action: 'decline', responseNote: '' })
      .expect(400);
    await auth(request(app).post(`${API}/owner/visits/${v2}/respond`), o.token)
      .send({ action: 'decline', responseNote: 'Call 01755512345 instead' })
      .expect(400);
    const declined = await auth(request(app).post(`${API}/owner/visits/${v2}/respond`), o.token)
      .send({ action: 'decline', responseNote: 'Busy during morning hours.' })
      .expect(200);
    expect(declined.body.visit.status).toBe('declined');

    // Renter 2 submits a new request and cancels it.
    const req3 = await auth(request(app).post(`${API}/visits/listing/${id}`), r2.token)
      .send({ preferredDate, timeSlot: 'evening' })
      .expect(201);
    const cancelled = await auth(
      request(app).post(`${API}/visits/${req3.body.visit.id}/cancel`),
      r2.token,
    ).expect(200);
    expect(cancelled.body.visit.status).toBe('cancelled');

    expect(await AuditLog.countDocuments({ action: 'visit.requested' })).toBe(3);
    expect(await AuditLog.countDocuments({ action: 'visit.updated' })).toBe(4);

    // Inbox: the owner hears about each new request, each renter about the owner's answers.
    const inbox = async (tok) =>
      (await auth(request(app).get(`${API}/notifications`), tok).expect(200)).body;
    const ownerInbox = await inbox(o.token);
    expect(ownerInbox.unreadCount).toBe(3);
    expect(ownerInbox.items.map((n) => n.type)).toEqual([
      'visit_request',
      'visit_request',
      'visit_request',
    ]);
    expect(ownerInbox.items.at(-1)).toMatchObject({
      title: 'New visit request',
      link: '/owner/visits',
    });
    expect(ownerInbox.items.at(-1).message).toContain('Renter One');
    const r1Inbox = await inbox(r1.token);
    expect(r1Inbox.items.map((n) => n.title)).toEqual([
      'Visit marked completed',
      'Visit request accepted',
    ]);
    expect(r1Inbox.items[1]).toMatchObject({ type: 'visit_update', link: '/dashboard#visits' });
    expect(r1Inbox.items[1].message).toContain("Owner's note: See you in the afternoon.");
    const r2Inbox = await inbox(r2.token);
    expect(r2Inbox.items.map((n) => n.title)).toEqual(['Visit request declined']);
    // Nothing in any inbox leaks the owner's private contact details.
    expect(JSON.stringify([ownerInbox, r1Inbox, r2Inbox])).not.toMatch(/01755512345|House 12/);
  });
});
