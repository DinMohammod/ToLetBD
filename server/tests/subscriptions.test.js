import sharp from 'sharp';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { Listing } from '../src/modules/listings/listing.model.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { Payment, Unlock } from '../src/modules/payments/payment.model.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import {
  CreditTransaction,
  UserSubscription,
} from '../src/modules/subscriptions/subscription.model.js';
import {
  creditPlans,
  runSubscriptionRenewals,
} from '../src/modules/subscriptions/subscription.service.js';
import { getPaymentProvider } from '../src/providers/payment/index.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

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
let ownerTok;
let adminTok;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
  const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
  await makeOwnerEligible(o.user.id);
  ownerTok = o.token;
  ({ token: adminTok } = await adminToken());
});
// These tests cover the old credit plans, still used by people who hold credit until it expires.
beforeEach(() => {
  creditPlans.retired = false;
});
afterEach(() => {
  creditPlans.retired = true;
  vi.restoreAllMocks();
});

async function liveListing() {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok)
    .send(BASICS)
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

/** Buys a plan through the mock checkout. */
async function buy(tok, plan, outcome = 'success') {
  const start = await auth(request(app).post(`${API}/subscriptions/subscribe`), tok)
    .send({ plan })
    .expect(201);
  await auth(request(app).post(`${API}/payments/mock/${start.body.payment.tranId}/complete`), tok)
    .send({ outcome })
    .expect(200);
  return start.body;
}

const me = async (tok) =>
  (await auth(request(app).get(`${API}/subscriptions/me`), tok).expect(200)).body;
const unlock = (id, tok) => auth(request(app).post(`${API}/listings/${id}/unlock`), tok);

describe('plans and prices', () => {
  it('lists the three plans and the unlock price of each property type, publicly', async () => {
    const res = await request(app).get(`${API}/subscriptions/plans`).expect(200);
    expect(
      res.body.plans.map((p) => [p.slug, p.priceBdt, p.creditBdt, p.bonusBdt, p.prioritySupport]),
    ).toEqual([
      ['basic', 299, 330, 31, false],
      ['standard', 599, 690, 91, false],
      ['premium', 999, 1200, 201, true],
    ]);
    expect(res.body.plans.find((p) => p.isPopular).slug).toBe('standard');
    expect(res.body.plans.every((p) => p.validityDays === 30)).toBe(true);
    const price = Object.fromEntries(
      res.body.unlockPrices.map((p) => [p.subcategoryKey, p.amountBdt]),
    );
    expect(price).toMatchObject({
      family_house: 50,
      apartment: 50,
      bachelor: 30,
      mess_hostel: 25,
      duplex: 100,
      shop: 100,
      showroom: 200,
      cold_storage: 250,
    });
  });
});

describe('buying a plan', () => {
  it('adds credit only after the payment is confirmed', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    await request(app).post(`${API}/subscriptions/subscribe`).send({ plan: 'basic' }).expect(401);
    await auth(request(app).post(`${API}/subscriptions/subscribe`), u.token)
      .send({ plan: 'gold' })
      .expect(400);

    await buy(u.token, 'basic', 'failed');
    expect((await me(u.token)).subscription).toBeNull();

    await buy(u.token, 'basic');
    const { subscription, history } = await me(u.token);
    expect(subscription).toMatchObject({
      plan: { slug: 'basic' },
      totalCredit: 330,
      remainingCredit: 330,
      carryForwardCredit: 0,
      autoRenew: true,
    });
    const days = (new Date(subscription.expiresAt) - new Date(subscription.startedAt)) / DAY;
    expect(days).toBe(30);
    expect(history.map((h) => [h.type, h.amount, h.balanceAfter])).toEqual([
      ['purchase', 330, 330],
    ]);
  });
});

describe('unlocking with credit', () => {
  it('deducts the price once, never charges twice, and asks for payment when short', async () => {
    const a = await liveListing();
    const b = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });

    const none = await unlock(a, u.token).expect(200);
    expect(none.body).toMatchObject({
      needsPayment: true,
      reason: 'no_pack',
      priceBdt: 50,
    });

    await buy(u.token, 'basic');
    const first = await unlock(a, u.token).expect(200);
    expect(first.body).toMatchObject({
      unlocked: true,
      source: 'credit',
      chargedBdt: 50,
      remainingCredit: 280,
    });
    const again = await unlock(a, u.token).expect(200);
    expect(again.body).toMatchObject({ unlocked: true, alreadyUnlocked: true, source: 'credit' });
    expect((await me(u.token)).subscription.remainingCredit).toBe(280);

    // The contact details are now visible.
    const page = await auth(request(app).get(`${API}/listings/${a}`), u.token).expect(200);
    expect(page.body.listing.unlocked).toBe(true);
    expect(page.body.listing.private.phones).toHaveLength(2);

    // Two simultaneous unlocks of the same listing: one charge only.
    const [r1, r2] = await Promise.all([unlock(b, u.token), unlock(b, u.token)]);
    expect([r1.body.chargedBdt, r2.body.chargedBdt].filter(Boolean)).toEqual([50]);
    expect((await me(u.token)).subscription.remainingCredit).toBe(230);
    expect(await Unlock.countDocuments({ user: u.user.id })).toBe(2);
    expect(await CreditTransaction.countDocuments({ user: u.user.id, type: 'unlock_deduct' })).toBe(
      2,
    );

    // Not enough credit left: no charge, offer the single unlock instead.
    await UserSubscription.updateOne(
      { user: u.user.id, status: 'active' },
      { remainingCredit: 20 },
    );
    const c = await liveListing();
    const short = await unlock(c, u.token).expect(200);
    expect(short.body).toMatchObject({
      needsPayment: true,
      reason: 'insufficient_credit',
      priceBdt: 50,
      remainingCredit: 20,
    });
    // The single unlock still works and records its source.
    const single = await auth(request(app).post(`${API}/payments/unlock/${c}`), u.token).expect(
      201,
    );
    await auth(
      request(app).post(`${API}/payments/mock/${single.body.payment.tranId}/complete`),
      u.token,
    )
      .send({ outcome: 'success' })
      .expect(200);
    expect((await Unlock.findOne({ user: u.user.id, listing: c }).lean()).source).toBe('single');
    expect((await me(u.token)).subscription.remainingCredit).toBe(20);
  });

  it('refuses expired credit, own listings and rented listings', async () => {
    const a = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic');
    await unlock(a, ownerTok).expect(403); // owner accounts never unlock (own listing included)

    await Listing.updateOne({ _id: a }, { availability: 'rented' });
    await unlock(a, u.token).expect(409);
    await Listing.updateOne({ _id: a }, { availability: 'available' });

    // Past 30 days, even before the job runs, the credit can't be used.
    await UserSubscription.updateOne(
      { user: u.user.id, status: 'active' },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const res = await unlock(a, u.token).expect(200);
    expect(res.body).toMatchObject({ needsPayment: true, reason: 'no_pack' });
  });
});

describe('renewal, carry-forward and expiry', () => {
  it('carries 25% of unused credit into a consecutive renewal and logs every step', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic');
    await UserSubscription.updateOne(
      { user: u.user.id, status: 'active' },
      { remainingCredit: 283 },
    );
    const start = await auth(request(app).post(`${API}/subscriptions/subscribe`), u.token)
      .send({ plan: 'standard' })
      .expect(201);
    expect(start.body.renewal).toBe(true);
    await auth(
      request(app).post(`${API}/payments/mock/${start.body.payment.tranId}/complete`),
      u.token,
    )
      .send({ outcome: 'success' })
      .expect(200);

    const { subscription, history } = await me(u.token);
    // floor(283 * 0.25) = 70
    expect(subscription).toMatchObject({
      plan: { slug: 'standard' },
      carryForwardCredit: 70,
      totalCredit: 760,
      remainingCredit: 760,
    });
    expect(history.slice(0, 3).map((h) => [h.type, h.amount, h.balanceAfter])).toEqual([
      ['renewal', 690, 760],
      ['carry_forward', 70, 70],
      ['expire', -283, 0],
    ]);
    expect(await UserSubscription.countDocuments({ user: u.user.id, status: 'active' })).toBe(1);
  });

  it('expires a cycle at 30 days when auto-renew is off, with no carry-forward', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic');
    const off = await auth(request(app).patch(`${API}/subscriptions/auto-renew`), u.token)
      .send({ autoRenew: false })
      .expect(200);
    expect(off.body.subscription.autoRenew).toBe(false);
    await UserSubscription.updateOne(
      { user: u.user.id, status: 'active' },
      { expiresAt: new Date(Date.now() - 1000) },
    );

    expect(await runSubscriptionRenewals()).toBe(1);
    expect(await runSubscriptionRenewals()).toBe(0); // handled once
    const after = await me(u.token);
    expect(after.subscription).toBeNull();
    expect(after.lastSubscription).toMatchObject({ status: 'expired', remainingCredit: 0 });
    expect(after.history[0]).toMatchObject({ type: 'expire', amount: -330, balanceAfter: 0 });
    await auth(request(app).patch(`${API}/subscriptions/auto-renew`), u.token)
      .send({ autoRenew: true })
      .expect(404);
  });

  it('auto-renews with carry-forward when the charge succeeds, and adds nothing when it fails', async () => {
    const provider = getPaymentProvider();
    const ok = await signUp(app, { phone: '01812345678' });
    const bad = await signUp(app, { phone: '01912345678' });
    await buy(ok.token, 'basic');
    await buy(bad.token, 'premium');
    await UserSubscription.updateMany(
      { status: 'active' },
      { expiresAt: new Date(Date.now() - 1000), remainingCredit: 100 },
    );

    const charge = vi
      .spyOn(provider, 'chargeRecurring')
      .mockImplementation(async ({ user }) =>
        user.phone === '01812345678' ? { ok: true } : { ok: false, reason: 'card declined' },
      );
    expect(await runSubscriptionRenewals()).toBe(2);
    expect(charge).toHaveBeenCalledTimes(2);

    const renewed = await me(ok.token);
    expect(renewed.subscription).toMatchObject({
      plan: { slug: 'basic' },
      carryForwardCredit: 25,
      remainingCredit: 355,
      autoRenew: true,
    });

    const failed = await me(bad.token);
    expect(failed.subscription).toBeNull();
    expect(failed.lastSubscription).toMatchObject({
      status: 'expired',
      renewalFailureReason: 'card declined',
    });
    expect(failed.history.some((h) => h.type === 'renewal')).toBe(false);
    expect(
      await Payment.countDocuments({ user: bad.user.id, autoRenewal: true, status: 'failed' }),
    ).toBe(1);
  });
});

describe('admin credit refund', () => {
  it('refunds a credit unlock once, to an active plan, admins only', async () => {
    const a = await liveListing();
    const b = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic');
    await unlock(a, u.token).expect(200); // 280 left

    const body = {
      userId: u.user.id,
      listingId: a,
      reason: 'wrong_contact',
      note: 'Both numbers were switched off',
    };
    await auth(request(app).post(`${API}/admin/credit-refund`), u.token)
      .send(body)
      .expect(403);
    await auth(request(app).post(`${API}/admin/credit-refund`), ownerTok)
      .send(body)
      .expect(403);
    await auth(request(app).post(`${API}/admin/credit-refund`), adminTok)
      .send({ ...body, note: 'x' })
      .expect(400);

    const res = await auth(request(app).post(`${API}/admin/credit-refund`), adminTok)
      .send(body)
      .expect(200);
    expect(res.body).toEqual({ refundedBdt: 50, remainingCredit: 330 });
    await auth(request(app).post(`${API}/admin/credit-refund`), adminTok)
      .send(body)
      .expect(409);
    const { history } = await me(u.token);
    expect(history[0]).toMatchObject({ type: 'refund', amount: 50, balanceAfter: 330 });

    // Not unlocked: nothing to refund.
    await auth(request(app).post(`${API}/admin/credit-refund`), adminTok)
      .send({ ...body, listingId: b })
      .expect(404);
  });
});

describe('admin plans and credit tools', () => {
  const edit = (slug, body, tok = adminTok) =>
    auth(request(app).patch(`${API}/admin/subscriptions/plans/${slug}`), tok).send(body);
  const basicEdit = (over = {}) => ({
    priceBdt: 349,
    creditBdt: 400,
    support: 'Basic support',
    prioritySupport: false,
    isPopular: false,
    isActive: true,
    expectedVersion: 1,
    note: 'Eid offer',
    ...over,
  });

  it('lets admins edit a plan for new purchases only, with versions and history', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic'); // bought at the old price: keeps ৳330 credit

    await auth(request(app).get(`${API}/admin/subscriptions/plans`), u.token).expect(403);
    await edit('basic', basicEdit(), ownerTok).expect(403);
    await edit('basic', basicEdit({ creditBdt: 100 })).expect(400); // credit below price
    await edit('basic', basicEdit({ note: '' })).expect(400);

    const res = await edit('basic', basicEdit()).expect(200);
    expect(res.body.plan).toMatchObject({
      priceBdt: 349,
      creditBdt: 400,
      bonusBdt: 51,
      version: 2,
      activeSubscribers: 1,
    });
    expect(res.body.plan.history[0]).toMatchObject({ version: 2, note: 'Eid offer', by: 'Admin' });
    await edit('basic', basicEdit({ priceBdt: 399, creditBdt: 450 })).expect(409); // stale version

    const pub = await request(app).get(`${API}/subscriptions/plans`).expect(200);
    expect(pub.body.plans.find((p) => p.slug === 'basic')).toMatchObject({
      priceBdt: 349,
      creditBdt: 400,
    });
    expect((await me(u.token)).subscription.remainingCredit).toBe(330);

    // Making Basic popular takes the badge from Standard; hiding it removes it from sale.
    await edit('basic', basicEdit({ expectedVersion: 2, isPopular: true, isActive: false })).expect(
      200,
    );
    const after = await request(app).get(`${API}/subscriptions/plans`).expect(200);
    expect(after.body.plans.map((p) => p.slug)).toEqual(['standard', 'premium']);
    expect(after.body.plans.some((p) => p.isPopular)).toBe(false);
    await auth(request(app).post(`${API}/subscriptions/subscribe`), u.token)
      .send({ plan: 'basic' })
      .expect(404);
  });

  it('shows stats and a user’s refundable credit unlocks', async () => {
    const a = await liveListing();
    const u = await signUp(app, { phone: '01812345678', name: 'Karim' });
    await buy(u.token, 'standard');
    await unlock(a, u.token).expect(200);

    const stats = await auth(request(app).get(`${API}/admin/subscriptions/stats`), adminTok).expect(
      200,
    );
    expect(stats.body).toMatchObject({
      activeSubscribers: 1,
      creditInWallets: 640,
      planPayments: 1,
      planRevenueBdt: 599,
      creditUnlocks: 1,
    });
    await auth(request(app).get(`${API}/admin/subscriptions/stats`), u.token).expect(403);

    const credit = await auth(
      request(app).get(`${API}/admin/subscriptions/users/${u.user.id}/credit`),
      adminTok,
    ).expect(200);
    expect(credit.body.user.name).toBe('Karim');
    expect(credit.body.subscription).toMatchObject({ planSlug: 'standard', remainingCredit: 640 });
    expect(credit.body.creditUnlocks).toEqual([
      expect.objectContaining({ listingId: a, amountBdt: 50, refundedAt: null }),
    ]);
  });
});

describe('credit plans are retired', () => {
  it('sells no new credit plans, but credit already held still unlocks', async () => {
    const a = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });
    await buy(u.token, 'basic'); // bought before the switch
    creditPlans.retired = true;
    const res = await auth(request(app).post(`${API}/subscriptions/subscribe`), u.token)
      .send({ plan: 'standard' })
      .expect(409);
    expect(res.body.error.message).toMatch(/category pack/);
    const done = await unlock(a, u.token).expect(200);
    expect(done.body).toMatchObject({ unlocked: true, source: 'credit', chargedBdt: 50 });
  });
});
