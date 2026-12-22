import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getEnv } from '../src/config/env.js';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { Listing } from '../src/modules/listings/listing.model.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { AvailabilityNotification } from '../src/modules/notifications/notification.model.js';
import { runDueAvailabilityEmails } from '../src/modules/notifications/availability.job.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { User } from '../src/modules/users/user.model.js';
import { testMailOutbox } from '../src/providers/mail/index.js';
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

const photo = (color = '#0f766e') =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
const jpg = (name) => ({ filename: `${name}.jpg`, contentType: 'image/jpeg' });

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
});

async function liveListing(ownerTok, adminTok, { nameplate = false, ...overrides } = {}) {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok).send({
    ...BASICS,
    ...overrides,
  });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), ownerTok)
    .attach('photo', await photo(), jpg('room'))
    .expect(201);
  await auth(request(app).put(`${API}/owner/listings/${id}/private`), ownerTok)
    .send(PRIVATE)
    .expect(200);
  if (nameplate) {
    const r = await auth(request(app).put(`${API}/owner/listings/${id}/nameplate`), ownerTok)
      .attach('photo', await photo('#222222'), jpg('nameplate'))
      .expect(200);
    expect(r.body.listing.hasNameplate).toBe(true);
  }
  const sub = await auth(request(app).post(`${API}/owner/listings/${id}/submit`), ownerTok);
  if (sub.status !== 200) throw new Error(JSON.stringify(sub.body));
  await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
    .send({ revision: sub.body.listing.revision })
    .expect(200);
  return id;
}

async function unlock(id, tok) {
  const init = await auth(request(app).post(`${API}/payments/unlock/${id}`), tok).expect(201);
  await auth(request(app).post(`${API}/payments/mock/${init.body.payment.tranId}/complete`), tok)
    .send({ outcome: 'success' })
    .expect(200);
}

async function submitIdentity(tok, status) {
  return auth(request(app).post(`${API}/owner/verification/identity`), tok)
    .attach('nidFront', await photo('#111111'), jpg('front'))
    .attach('nidBack', await photo('#222222'), jpg('back'))
    .attach('selfie', await photo('#333333'), jpg('selfie'))
    .expect(status);
}

describe('owner document verification', () => {
  it('keeps documents private, lets only admins open them, and raises the badge tier', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();

    const start = await auth(request(app).get(`${API}/owner/verification`), o.token).expect(200);
    expect(start.body.verification.identity.status).toBe('unverified');
    expect(start.body.verification.livenessPrompt).toBeTruthy();

    const initialAll = await auth(
      request(app).get(`${API}/admin/verifications?status=all`),
      adminTok,
    ).expect(200);
    expect(initialAll.body.items).toEqual([]);

    // All three photos are required.
    await auth(request(app).post(`${API}/owner/verification/identity`), o.token)
      .attach('nidFront', await photo(), jpg('front'))
      .expect(400);

    const sent = await submitIdentity(o.token, 201);
    expect(sent.body.verification.identity.status).toBe('pending');
    await submitIdentity(o.token, 409); // no double submit while pending
    // The owner's own view has statuses only: no keys, no URLs.
    expect(JSON.stringify(sent.body)).not.toMatch(/Key|url|\/media\//i);

    // Files are encrypted on disk, outside the public media folder.
    const files = await fs.readdir(getEnv().PRIVATE_UPLOAD_DIR);
    expect(files.length).toBeGreaterThanOrEqual(3);
    const raw = await fs.readFile(path.join(getEnv().PRIVATE_UPLOAD_DIR, files[0]));
    expect(raw.subarray(0, 4).toString()).not.toBe('RIFF');
    await request(app).get(`${API}/media/${files[0]}`).expect(404);

    // Renters and owners can't reach the admin list or the documents.
    await auth(request(app).get(`${API}/admin/verifications`), renter.token).expect(403);
    await auth(request(app).get(`${API}/admin/verifications`), o.token).expect(403);

    const list = await auth(request(app).get(`${API}/admin/verifications`), adminTok).expect(200);
    expect(list.body.items).toHaveLength(1);
    const vId = list.body.items[0].id;
    // No listings yet: owners can only list once verified.
    expect(list.body.items[0].owner.listings).toEqual({ total: 0, live: 0, byType: [] });
    expect(list.body.items[0].identity.livenessPrompt).toBeTruthy();
    expect(JSON.stringify(list.body)).not.toMatch(/Key"|\/media\//);
    await auth(
      request(app).get(`${API}/admin/verifications/${vId}/documents/nid_front`),
      o.token,
    ).expect(403);
    const doc = await auth(
      request(app).get(`${API}/admin/verifications/${vId}/documents/selfie`),
      adminTok,
    ).expect(200);
    expect(doc.headers['content-type']).toBe('image/webp');
    expect(doc.headers['cache-control']).toBe('no-store');
    expect(await AuditLog.countDocuments({ action: 'verification.document_viewed' })).toBe(1);

    // Approve identity → ID Verified on the owner's listings.
    await auth(request(app).post(`${API}/admin/verifications/${vId}/review`), adminTok)
      .send({ part: 'identity', action: 'approve' })
      .expect(200);
    // Add contact numbers so the newly verified owner can create a listing.
    await auth(request(app).patch(`${API}/users/me/contact`), o.token)
      .send({ contactPhone: '01711112222', whatsappPhone: '01811112222' })
      .expect(200);
    const id = await liveListing(o.token, adminTok);
    const withListing = await auth(
      request(app).get(`${API}/admin/verifications?status=all`),
      adminTok,
    ).expect(200);
    expect(withListing.body.items[0].owner.listings).toMatchObject({ total: 1, live: 1 });
    let pub = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(pub.body.listing.verificationTier).toBe('id_verified');

    // Ownership proof → Fully Verified once approved.
    await auth(request(app).post(`${API}/owner/verification/ownership`), o.token)
      .field('docType', 'electricity_bill')
      .attach('document', await photo('#444444'), jpg('bill'))
      .expect(201);
    await auth(request(app).post(`${API}/admin/verifications/${vId}/review`), adminTok)
      .send({ part: 'ownership', action: 'approve' })
      .expect(200);
    pub = await request(app).get(`${API}/listings?limit=10&page=1`).expect(200);
    expect(pub.body.items.find((c) => c.id === id).verificationTier).toBe('fully_verified');
    // Already-approved parts can't be reviewed again.
    await auth(request(app).post(`${API}/admin/verifications/${vId}/review`), adminTok)
      .send({ part: 'identity', action: 'reject' })
      .expect(409);

    // New listings by a verified owner start with the badge.
    const fresh = await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send(BASICS)
      .expect(201);
    expect(fresh.body.listing.verificationTier).toBe('fully_verified');
  });

  it('lets an owner resubmit after a rejection and shows the admin note', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const { token: adminTok } = await adminToken();
    await submitIdentity(o.token, 201);
    const list = await auth(request(app).get(`${API}/admin/verifications`), adminTok);
    await auth(
      request(app).post(`${API}/admin/verifications/${list.body.items[0].id}/review`),
      adminTok,
    )
      .send({ part: 'identity', action: 'reject', note: 'NID photo is blurry' })
      .expect(200);
    const mine = await auth(request(app).get(`${API}/owner/verification`), o.token);
    expect(mine.body.verification.identity).toMatchObject({
      status: 'rejected',
      reviewNote: 'NID photo is blurry',
    });
    expect(mine.body.verification.tier).toBe('unverified');
    await submitIdentity(o.token, 201);
  });

  it('is only for owners and agents', async () => {
    const renter = await signUp(app, { phone: '01812345678' });
    await auth(request(app).get(`${API}/owner/verification`), renter.token).expect(403);
  });
});

describe('poster type and locked nameplate', () => {
  it('shows the poster badge and reveals the nameplate only after unlock', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const other = await signUp(app, { phone: '01912345678' });
    const { token: adminTok } = await adminToken();
    const id = await liveListing(o.token, adminTok, { nameplate: true, postedBy: 'agent' });

    const anon = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(anon.body.listing.postedBy).toBe('agent');
    expect(anon.body.listing.locked.nameplate).toBe(true);
    expect(anon.body.listing.private).toBeUndefined();
    expect(JSON.stringify(anon.body)).not.toMatch(/nameplateKey|\.enc/);
    const cards = await request(app).get(`${API}/listings?limit=10&page=1`).expect(200);
    expect(cards.body.items[0].postedBy).toBe('agent');

    await request(app).get(`${API}/listings/${id}/nameplate`).expect(401);
    await auth(request(app).get(`${API}/listings/${id}/nameplate`), other.token).expect(403);
    await auth(request(app).get(`${API}/listings/${id}/nameplate`), o.token).expect(200);
    await auth(request(app).get(`${API}/listings/${id}/nameplate`), adminTok).expect(200);

    await unlock(id, renter.token);
    const unlocked = await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(
      200,
    );
    expect(unlocked.body.listing.private.hasNameplate).toBe(true);
    const img = await auth(
      request(app).get(`${API}/listings/${id}/nameplate`),
      renter.token,
    ).expect(200);
    expect(img.headers['content-type']).toBe('image/webp');
    expect(img.headers['cache-control']).toContain('no-store');
  });

  it('rejects an unknown poster type', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send({ ...BASICS, postedBy: 'broker' })
      .expect(400);
  });
});

describe('still available? check and rented listings', () => {
  it('emails the owner when the 2-hour check is due, once, and hides rented listings', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const late = await signUp(app, { phone: '01912345678' });
    const { token: adminTok } = await adminToken();
    await User.updateOne({ _id: o.user.id }, { email: 'owner@example.com', emailVerified: true });
    const id = await liveListing(o.token, adminTok);
    await unlock(id, renter.token);

    const n = await AvailabilityNotification.findOne({ listing: id }).lean();
    expect(n.notifyAt.getTime() - n.createdAt.getTime()).toBeGreaterThanOrEqual(
      2 * 60 * 60 * 1000 - 1000,
    );
    // Not due yet: nothing sent.
    expect(await runDueAvailabilityEmails(new Date())).toBe(0);
    const due = new Date(n.notifyAt.getTime() + 60_000);
    const before = testMailOutbox.length;
    expect(await runDueAvailabilityEmails(due)).toBe(1);
    expect(await runDueAvailabilityEmails(due)).toBe(0); // only once
    const mail = testMailOutbox.slice(before);
    expect(mail).toHaveLength(1);
    expect(mail[0].to).toBe('owner@example.com');
    expect(mail[0].subject).toContain('still available');

    // "Still available" records the confirmation.
    await auth(request(app).post(`${API}/owner/notifications/${n._id}/answer`), o.token)
      .send({ availability: 'available' })
      .expect(200);
    expect((await Listing.findById(id).lean()).lastConfirmedAt).toBeInstanceOf(Date);

    // "Already rented" takes it out of search and stops new unlocks.
    await auth(request(app).patch(`${API}/owner/listings/${id}/availability`), o.token)
      .send({ availability: 'rented' })
      .expect(200);
    const search = await request(app).get(`${API}/listings?limit=10&page=1`).expect(200);
    expect(search.body.items.find((c) => c.id === id)).toBeUndefined();
    const filtered = await request(app)
      .get(`${API}/listings?limit=10&page=1&availability=rented`)
      .expect(200);
    expect(filtered.body.total).toBe(0);
    await auth(request(app).post(`${API}/payments/unlock/${id}`), late.token).expect(409);
    // The renter who already unlocked still has the page.
    await auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200);
  });
});

describe('reviews', () => {
  it('lets renters who unlocked review once, without contact details', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678', name: 'Karim Hossain' });
    const stranger = await signUp(app, { phone: '01912345678' });
    const { token: adminTok } = await adminToken();
    const id = await liveListing(o.token, adminTok);
    const body = {
      rating: 4,
      comment: 'Good water supply and the owner answered quickly.',
      tags: ['good_water', 'responsive_owner'],
    };

    await request(app).post(`${API}/listings/${id}/reviews`).send(body).expect(401);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), stranger.token)
      .send(body)
      .expect(403);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), o.token)
      .send(body)
      .expect(403);

    await unlock(id, renter.token);
    const before = await auth(request(app).get(`${API}/listings/${id}/reviews`), renter.token);
    expect(before.body.viewer.canReview).toBe(true);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), renter.token)
      .send({ ...body, comment: 'Call me on 01712345678 for details please' })
      .expect(400);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), renter.token)
      .send({ ...body, rating: 6 })
      .expect(400);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), renter.token)
      .send(body)
      .expect(201);
    await auth(request(app).post(`${API}/listings/${id}/reviews`), renter.token)
      .send(body)
      .expect(409);

    const pub = await request(app).get(`${API}/listings/${id}/reviews`).expect(200);
    expect(pub.body).toMatchObject({ average: 4, count: 1, viewer: null });
    expect(pub.body.items[0]).toMatchObject({ reviewer: 'Karim', rating: 4 });
    expect(JSON.stringify(pub.body)).not.toMatch(/01812345678|Hossain/);
    const after = await auth(request(app).get(`${API}/listings/${id}/reviews`), renter.token);
    expect(after.body.viewer).toMatchObject({ canReview: false });
    expect(after.body.viewer.myReviewId).toBeTruthy();

    await auth(request(app).delete(`${API}/listings/${id}/reviews/mine`), renter.token).expect(204);
  });
});

describe('complaint reviews', () => {
  const report = {
    reason: 'already_rented',
    details: 'The owner said it was rented last week already.',
  };

  it('stops admins from filing complaints but lets everyone else', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await liveListing(o.token, adminTok);

    const general = {
      reason: 'technical_bug',
      subject: 'Page error',
      details: 'The page shows an error.',
    };
    const a = await auth(request(app).post(`${API}/complaints`), adminTok)
      .send(general)
      .expect(403);
    expect(a.body.error.message).toBe('Admins cannot submit complaints');
    await auth(request(app).post(`${API}/complaints/listing/${id}`), adminTok)
      .send(report)
      .expect(403);

    await auth(request(app).post(`${API}/complaints`), o.token)
      .send(general)
      .expect(201);
    await auth(request(app).post(`${API}/complaints/listing/${id}`), renter.token)
      .send(report)
      .expect(201);
    const mine = await auth(request(app).get(`${API}/complaints/my`), renter.token).expect(200);
    expect(mine.body.items).toHaveLength(1);
  });

  it('lets only admins list, search, review and act, and keeps internal notes private', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner', name: 'Owner Ali' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678', name: 'Rina Akter' });
    const { token: adminTok } = await adminToken();
    const id = await liveListing(o.token, adminTok);
    await auth(request(app).post(`${API}/complaints/listing/${id}`), renter.token)
      .send(report)
      .expect(201);

    await auth(request(app).get(`${API}/admin/complaints`), renter.token).expect(403);
    await auth(request(app).get(`${API}/admin/complaints`), o.token).expect(403);
    await request(app).get(`${API}/admin/complaints`).expect(401);

    const list = await auth(request(app).get(`${API}/admin/complaints`), adminTok).expect(200);
    expect(list.body.stats).toMatchObject({ total: 1, open: 1, investigating: 0 });
    const cId = list.body.items[0].id;
    expect(list.body.items[0].reporter.name).toBe('Rina Akter');
    for (const q of ['Rina', '1812345', id, 'Kandirpar']) {
      const r = await auth(
        request(app).get(`${API}/admin/complaints`).query({ q }),
        adminTok,
      ).expect(200);
      expect(r.body.total).toBe(1);
    }
    const none = await auth(
      request(app).get(`${API}/admin/complaints`).query({ q: 'nothing-like-this', status: 'open' }),
      adminTok,
    ).expect(200);
    expect(none.body.total).toBe(0);

    await auth(request(app).patch(`${API}/admin/complaints/${cId}`), renter.token)
      .send({ status: 'investigating' })
      .expect(403);
    // Closing needs a note for the reporter; a warning needs a reason.
    await auth(request(app).patch(`${API}/admin/complaints/${cId}`), adminTok)
      .send({ status: 'resolved' })
      .expect(400);
    await auth(request(app).patch(`${API}/admin/complaints/${cId}`), adminTok)
      .send({ status: 'investigating', action: 'warn_owner' })
      .expect(400);

    const step = await auth(request(app).patch(`${API}/admin/complaints/${cId}`), adminTok)
      .send({
        status: 'investigating',
        internalNote: 'Called the owner, waiting for reply',
        action: 'warn_owner',
        warningReason: 'Keep availability up to date',
      })
      .expect(200);
    expect(step.body.complaint.internalNotes).toHaveLength(1);
    expect(step.body.complaint.listingOwner.warnings).toBe(1);

    const done = await auth(request(app).patch(`${API}/admin/complaints/${cId}`), adminTok)
      .send({
        status: 'resolved',
        resolutionNote: 'Listing hidden. Thanks!',
        action: 'hide_listing',
      })
      .expect(200);
    expect(done.body.complaint.status).toBe('resolved');
    expect((await Listing.findById(id).lean()).status).toBe('archived');
    await auth(request(app).patch(`${API}/admin/complaints/${cId}`), adminTok)
      .send({ status: 'resolved', resolutionNote: 'Again', action: 'hide_listing' })
      .expect(409);

    // The reporter sees the outcome and note, never the internal notes or actions.
    const mine = await auth(request(app).get(`${API}/complaints/my`), renter.token).expect(200);
    expect(mine.body.items[0]).toMatchObject({
      status: 'resolved',
      resolutionNote: 'Listing hidden. Thanks!',
    });
    expect(JSON.stringify(mine.body)).not.toMatch(/Called the owner|internalNotes|warn/);
    expect(await AuditLog.countDocuments({ action: 'user.warned' })).toBe(1);

    // The reporter's inbox: one notice per visible change, never the internal note or the warning.
    const inbox = await auth(request(app).get(`${API}/notifications`), renter.token).expect(200);
    expect(inbox.body.unreadCount).toBe(2);
    expect(inbox.body.items.map((n) => n.title)).toEqual([
      'Complaint resolved',
      'Complaint in review',
    ]);
    expect(inbox.body.items[0]).toMatchObject({ type: 'complaint_update', link: '/complaints' });
    expect(inbox.body.items[0].message).toContain('Listing hidden. Thanks!');
    expect(JSON.stringify(inbox.body)).not.toMatch(/Called the owner|Keep availability/);
  });
});

describe('who can see listing counts and ownership', () => {
  /** Every key anywhere in a response, to prove owner data is not there. */
  const allKeys = (v, out = []) => {
    if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        out.push(k);
        allKeys(x, out);
      }
    return out;
  };
  const OWNER_KEYS =
    /^(owner|ownerId|listingOwner|listings|listingCount|ownerListingCount|totalListings)$/i;

  it('keeps owner identity and listing counts out of every public response', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await liveListing(o.token, adminTok);

    const responses = await Promise.all([
      request(app).get(`${API}/listings?limit=10&page=1`).expect(200),
      request(app).get(`${API}/listings/${id}`).expect(200),
      auth(request(app).get(`${API}/listings/${id}`), renter.token).expect(200),
      request(app).get(`${API}/listings/${id}/reviews`).expect(200),
    ]);
    for (const r of responses) {
      expect(allKeys(r.body).filter((k) => OWNER_KEYS.test(k))).toEqual([]);
      expect(JSON.stringify(r.body)).not.toContain(o.user.id);
    }
  });

  it('shows owners only their own listings and counts, and blocks admin data', async () => {
    const a = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const b = await signUp(app, { phone: '01912345678', accountType: 'owner' });
    await makeOwnerEligible(a.user.id);
    await makeOwnerEligible(b.user.id, {
      contactPhone: '01733334444',
      whatsappPhone: '01833334444',
    });
    const { token: adminTok } = await adminToken();
    const aId = await liveListing(a.token, adminTok);
    await auth(request(app).post(`${API}/owner/listings`), a.token)
      .send(BASICS)
      .expect(201); // draft
    const bId = await liveListing(b.token, adminTok);

    const mine = await auth(request(app).get(`${API}/owner/listings`), a.token).expect(200);
    expect(mine.body.items).toHaveLength(2);
    expect(mine.body.items.map((l) => l.id)).not.toContain(bId);

    // Another owner's listing by id: not found, whatever the method.
    await auth(request(app).get(`${API}/owner/listings/${bId}`), a.token).expect(404);
    await auth(request(app).patch(`${API}/owner/listings/${bId}`), a.token)
      .send({ title: 'Trying to change someone else listing' })
      .expect(404);
    await auth(request(app).delete(`${API}/owner/listings/${bId}`), a.token).expect(404);

    const stats = await auth(request(app).get(`${API}/owner/analytics`), a.token).expect(200);
    expect(stats.body.summary).toMatchObject({
      totalListings: 2,
      publishedListings: 1,
      draftListings: 1,
      pendingReviewListings: 0,
    });
    expect(JSON.stringify(stats.body)).not.toContain(bId);

    for (const path of ['/admin/listings', '/admin/users', '/admin/verifications']) {
      await auth(request(app).get(`${API}${path}`), a.token).expect(403);
    }
    await request(app).get(`${API}/admin/listings`).expect(401);
    expect(aId).toBeTruthy();
  });

  it('gives admins per-owner counts and an owner filter with contact details', async () => {
    const a = await signUp(app, { phone: '01712345678', accountType: 'owner', name: 'Owner A' });
    const b = await signUp(app, { phone: '01912345678', accountType: 'owner', name: 'Owner B' });
    await makeOwnerEligible(a.user.id);
    await makeOwnerEligible(b.user.id, {
      contactPhone: '01733334444',
      whatsappPhone: '01833334444',
    });
    const { token: adminTok } = await adminToken();
    await liveListing(a.token, adminTok);
    await liveListing(a.token, adminTok);
    await liveListing(b.token, adminTok);

    const users = await auth(request(app).get(`${API}/admin/users?limit=20`), adminTok).expect(200);
    const byName = Object.fromEntries(users.body.items.map((u) => [u.name, u.listings]));
    expect(byName['Owner A']).toMatchObject({ total: 2, live: 2 });
    expect(byName['Owner A'].byType).toEqual([
      { key: 'apartment', name: expect.any(String), total: 2, live: 2 },
    ]);
    expect(byName['Owner B']).toMatchObject({ total: 1, live: 1 });

    // Owners overview: most listings first, split by property type, admins only.
    const ownersView = await auth(request(app).get(`${API}/admin/owners`), adminTok).expect(200);
    expect(ownersView.body.items.map((o) => [o.name, o.listings.total])).toEqual([
      ['Owner A', 2],
      ['Owner B', 1],
    ]);
    expect(ownersView.body.summary).toMatchObject({ owners: 2, withListings: 2, listings: 3 });
    expect(ownersView.body.summary.byType[0]).toMatchObject({
      key: 'apartment',
      total: 3,
      owners: 2,
    });
    const found = await auth(request(app).get(`${API}/admin/owners?search=Owner%20B`), adminTok);
    expect(found.body.items.map((o) => o.name)).toEqual(['Owner B']);
    await auth(request(app).get(`${API}/admin/owners`), a.token).expect(403);

    const onlyA = await auth(
      request(app).get(`${API}/admin/listings?ownerId=${a.user.id}`),
      adminTok,
    ).expect(200);
    expect(onlyA.body.total).toBe(2);
    expect(onlyA.body.items.every((l) => l.owner.id === a.user.id)).toBe(true);
    expect(onlyA.body.items[0].owner).toMatchObject({ name: 'Owner A', phone: '01712345678' });
    expect(onlyA.body.owner).toMatchObject({ id: a.user.id, name: 'Owner A' });
    await auth(request(app).get(`${API}/admin/listings?ownerId=nope`), adminTok).expect(400);
  });
});
