import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { Listing } from '../src/modules/listings/listing.model.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { OwnerSubscription } from '../src/modules/ownerPlans/ownerPlan.model.js';
import { runOwnerPlanJob } from '../src/modules/ownerPlans/ownerPlan.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { adminToken, giveOwnerPlan, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);
const DAY = 24 * 60 * 60 * 1000;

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
const photo = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#0f766e' } })
    .jpeg()
    .toBuffer();

let app;
let adminTok;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
  ({ token: adminTok } = await adminToken());
});

/** A complete listing; submitted (and approved) only if asked. Returns { id, submit }. */
async function draft(tok) {
  const created = await auth(request(app).post(`${API}/owner/listings`), tok)
    .send(BASICS)
    .expect(201);
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), tok)
    .attach('photo', await photo(), { filename: 'a.jpg', contentType: 'image/jpeg' })
    .expect(201);
  await auth(request(app).put(`${API}/owner/listings/${id}/private`), tok)
    .send(PRIVATE)
    .expect(200);
  return id;
}
const submit = (id, tok) => auth(request(app).post(`${API}/owner/listings/${id}/submit`), tok);
async function live(tok) {
  const id = await draft(tok);
  const s = await submit(id, tok).expect(200);
  await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
    .send({ revision: s.body.listing.revision })
    .expect(200);
  return id;
}
async function owner(phone = '01712345678', plan = null) {
  const o = await signUp(app, { phone, accountType: 'owner' });
  await makeOwnerEligible(o.user.id, { plan });
  return o;
}
async function pay(tok, path, body, outcome = 'success') {
  const start = await auth(request(app).post(`${API}${path}`), tok).send(body);
  if (start.status >= 300) return start;
  await auth(request(app).post(`${API}/payments/mock/${start.body.payment.tranId}/complete`), tok)
    .send({ outcome })
    .expect(200);
  return start;
}
const me = async (tok) =>
  (await auth(request(app).get(`${API}/owner/subscription/me`), tok).expect(200)).body;
const endCycle = (ownerId) =>
  OwnerSubscription.updateOne(
    { owner: ownerId, status: 'active' },
    { expiresAt: new Date(Date.now() - 1000) },
  );

describe('owner plans', () => {
  it('lists the active plans and featured add-ons to owners only', async () => {
    const o = await owner();
    const seeker = await signUp(app, { phone: '01812345678' });
    await auth(request(app).get(`${API}/owner/subscription/plans`), seeker.token).expect(403);
    const res = await auth(request(app).get(`${API}/owner/subscription/plans`), o.token).expect(
      200,
    );
    expect(res.body.plans.map((p) => [p.slug, p.priceBdt, p.activeListingLimit])).toEqual([
      ['free', 0, 1],
      ['starter', 299, 5],
      ['growth', 699, 15],
      ['professional', 1499, 50],
    ]);
    expect(res.body.featuredPlans.map((p) => [p.slug, p.durationDays, p.priceBdt])).toEqual([
      ['boost', 7, 99],
      ['popular', 15, 179],
      ['premium', 30, 299],
    ]);
  });

  it('enforces the active listing limit, counting neither rented nor hidden listings', async () => {
    const o = await owner();
    const first = await live(o.token);
    const second = await draft(o.token);
    const blocked = await submit(second, o.token).expect(403);
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect((await me(o.token)).usage).toMatchObject({ activeListings: 1, activeListingLimit: 1 });

    // Rented listings free the slot; making it available again needs a slot.
    await auth(request(app).patch(`${API}/owner/listings/${first}/availability`), o.token)
      .send({ availability: 'rented' })
      .expect(200);
    await submit(second, o.token).expect(200);
    await auth(request(app).patch(`${API}/owner/listings/${first}/availability`), o.token)
      .send({ availability: 'available' })
      .expect(403);
  });

  it('enforces the photo limit of the plan', async () => {
    const o = await owner();
    const id = await draft(o.token); // 1 photo
    for (let i = 0; i < 4; i += 1) {
      await auth(request(app).post(`${API}/owner/listings/${id}/photos`), o.token)
        .attach('photo', await photo(), { filename: 'a.jpg', contentType: 'image/jpeg' })
        .expect(201);
    }
    const sixth = await auth(request(app).post(`${API}/owner/listings/${id}/photos`), o.token)
      .attach('photo', await photo(), { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(403);
    expect(sixth.body.error.message).toMatch(/5 photos/);
  });

  it('subscribes, renews, upgrades now, downgrades later and cancels', async () => {
    const o = await owner();
    await pay(o.token, '/owner/subscription/subscribe', { plan: 'free' }).then((r) =>
      expect(r.status).toBe(400),
    );
    await pay(o.token, '/owner/subscription/subscribe', { plan: 'starter' }, 'failed');
    expect((await me(o.token)).plan.slug).toBe('free');

    await pay(o.token, '/owner/subscription/subscribe', { plan: 'starter' });
    let m = await me(o.token);
    expect(m.plan.slug).toBe('starter');
    expect(m.usage.activeListingLimit).toBe(5);
    const firstEnd = new Date(m.cycle.expiresAt);

    await pay(o.token, '/owner/subscription/subscribe', { plan: 'starter' }); // renewal
    m = await me(o.token);
    expect(new Date(m.cycle.expiresAt) - firstEnd).toBe(30 * DAY);

    await pay(o.token, '/owner/subscription/subscribe', { plan: 'growth' }); // upgrade
    m = await me(o.token);
    expect(m.plan.slug).toBe('growth');
    expect(Math.round((new Date(m.cycle.expiresAt) - Date.now()) / DAY)).toBe(30);

    const down = await auth(request(app).post(`${API}/owner/subscription/subscribe`), o.token)
      .send({ plan: 'starter' })
      .expect(409);
    expect(down.body.error.message).toMatch(/downgrade/i);
    await pay(o.token, '/owner/subscription/downgrade', { plan: 'starter' });
    m = await me(o.token);
    expect(m.plan.slug).toBe('growth'); // still Growth until the end
    expect(m.cycle).toMatchObject({ scheduledDowngrade: 'starter', scheduledDowngradePaid: true });

    await auth(request(app).post(`${API}/owner/subscription/cancel`), o.token).expect(200);
    m = await me(o.token);
    expect(m.cycle.cancelledAt).toBeTruthy();
    expect(m.history.map((h) => h.type)).toEqual(
      expect.arrayContaining(['subscribe', 'renewal', 'upgrade', 'downgrade', 'cancellation']),
    );

    // At the end of the cycle the paid downgrade starts.
    await endCycle(o.user.id);
    expect(await runOwnerPlanJob()).toBe(1);
    expect((await me(o.token)).plan.slug).toBe('starter');
  });

  it('moves to Free at expiry and unpublishes extra listings without deleting them', async () => {
    const o = await owner('01712345678', 'starter');
    const ids = [];
    for (let i = 0; i < 3; i += 1) ids.push(await live(o.token));
    const total = await Listing.countDocuments({ owner: o.user.id });

    await endCycle(o.user.id);
    await runOwnerPlanJob();
    const m = await me(o.token);
    expect(m.plan.slug).toBe('free');
    expect(m.usage).toMatchObject({ activeListings: 1, hiddenByPlan: 2 });
    expect(await Listing.countDocuments({ owner: o.user.id })).toBe(total);
    const rows = await Listing.find({ owner: o.user.id }).lean();
    expect(rows.filter((l) => l.status === 'published')).toHaveLength(1);
    expect(rows.filter((l) => l.hiddenReason === 'plan_limit')).toHaveLength(2);

    const hidden = rows.find((l) => l.hiddenReason === 'plan_limit')._id.toString();
    await auth(request(app).post(`${API}/owner/listings/${hidden}/restore`), o.token).expect(403);
    await giveOwnerPlan(o.user.id, 'starter');
    await auth(request(app).post(`${API}/owner/listings/${hidden}/restore`), o.token).expect(200);
    expect((await Listing.findById(hidden).lean()).hiddenReason).toBeNull();
  });

  it('moves to Free at the end when a Free downgrade is scheduled', async () => {
    const o = await owner('01712345678', 'growth');
    const res = await auth(request(app).post(`${API}/owner/subscription/downgrade`), o.token)
      .send({ plan: 'free' })
      .expect(200);
    expect(res.body.scheduled).toBe(true);
    await endCycle(o.user.id);
    await runOwnerPlanJob();
    expect((await me(o.token)).plan.slug).toBe('free');
  });
});

describe('featured add-ons and the separate unlock economy', () => {
  it('features a live listing first in search until it ends', async () => {
    const a = await owner('01712345678', 'professional');
    const older = await live(a.token);
    await live(a.token);
    await pay(a.token, `/owner/listings/${older}/feature`, { plan: 'boost' });

    let search = await request(app).get(`${API}/listings?limit=10&page=1`).expect(200);
    expect(search.body.items[0]).toMatchObject({ id: older, featured: true });
    expect((await me(a.token)).featured[0]).toMatchObject({ planSlug: 'boost', status: 'active' });

    await Listing.updateOne({ _id: older }, { featuredUntil: new Date(Date.now() - 1000) });
    await runOwnerPlanJob();
    search = await request(app).get(`${API}/listings?limit=10&page=1`).expect(200);
    expect(search.body.items.find((c) => c.id === older).featured).toBe(false);

    const d = await draft(a.token);
    await auth(request(app).post(`${API}/owner/listings/${d}/feature`), a.token)
      .send({ plan: 'boost' })
      .expect(409);
  });

  it('never makes contact details free because the owner pays for a plan', async () => {
    const a = await owner('01712345678', 'professional');
    const id = await live(a.token);
    const seeker = await signUp(app, { phone: '01812345678' });
    const page = await auth(request(app).get(`${API}/listings/${id}`), seeker.token).expect(200);
    expect(page.body.listing.unlocked).toBe(false);
    expect(page.body.listing.private).toBeUndefined();
    const res = await auth(request(app).post(`${API}/listings/${id}/unlock`), seeker.token).expect(
      200,
    );
    expect(res.body).toMatchObject({ needsPayment: true, priceBdt: 50 });
    // Plans never touch the verification badge.
    expect(page.body.listing.verificationTier).toBe('id_verified');
  });
});

describe('admin owner subscriptions', () => {
  it('shows KPIs, lists and history, edits plans and cancels, admins only', async () => {
    const a = await owner('01712345678');
    const b = await owner('01912345678');
    await pay(a.token, '/owner/subscription/subscribe', { plan: 'starter' });
    await pay(b.token, '/owner/subscription/subscribe', { plan: 'growth' });
    for (const tok of [a.token]) {
      await auth(request(app).get(`${API}/admin/owner-subscriptions/overview`), tok).expect(403);
    }

    const ov = await auth(
      request(app).get(`${API}/admin/owner-subscriptions/overview`),
      adminTok,
    ).expect(200);
    expect(ov.body).toMatchObject({
      totalSubscribers: 2,
      activeSubscriptions: 2,
      monthlyRevenueBdt: 299 + 699,
    });
    expect(ov.body.planBreakdown.find((p) => p.slug === 'starter').subscribers).toBe(1);

    const list = await auth(
      request(app).get(`${API}/admin/owner-subscriptions?plan=growth`),
      adminTok,
    ).expect(200);
    expect(list.body.items).toHaveLength(1);
    const tx = await auth(
      request(app).get(`${API}/admin/owner-subscriptions/transactions`),
      adminTok,
    ).expect(200);
    expect(tx.body.items.map((t) => t.type)).toEqual(['subscribe', 'subscribe']);

    // Enable Enterprise; Free must stay free.
    const ent = {
      priceBdt: 2999,
      activeListingLimit: 100,
      maxImagesPerListing: 30,
      maxVideosPerListing: 5,
      maxManagers: 10,
      prioritySupport: true,
      isActive: true,
      note: 'Launch Enterprise',
    };
    await auth(request(app).patch(`${API}/admin/owner-subscriptions/plans/enterprise`), a.token)
      .send(ent)
      .expect(403);
    await auth(request(app).patch(`${API}/admin/owner-subscriptions/plans/enterprise`), adminTok)
      .send(ent)
      .expect(200);
    const plans = await auth(request(app).get(`${API}/owner/subscription/plans`), a.token);
    expect(plans.body.plans.map((p) => p.slug)).toContain('enterprise');
    await auth(request(app).patch(`${API}/admin/owner-subscriptions/plans/free`), adminTok)
      .send({ ...ent, priceBdt: 99, activeListingLimit: 1, maxImagesPerListing: 5 })
      .expect(400);

    // Admin cancel: back to Free at once.
    const subId = list.body.items[0].id;
    await auth(request(app).post(`${API}/admin/owner-subscriptions/${subId}/cancel`), adminTok)
      .send({ reason: 'Chargeback' })
      .expect(200);
    expect((await me(b.token)).plan.slug).toBe('free');
    await auth(request(app).post(`${API}/admin/owner-subscriptions/${subId}/cancel`), adminTok)
      .send({})
      .expect(409);
  });
});
