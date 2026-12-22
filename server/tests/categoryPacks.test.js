import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { expirePacks } from '../src/modules/categoryPacks/categoryPack.service.js';
import { UserCategoryPack } from '../src/modules/categoryPacks/categoryPack.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { Listing } from '../src/modules/listings/listing.model.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { Payment, Unlock } from '../src/modules/payments/payment.model.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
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

/** A live apartment listing; pass a type to relabel it (e.g. 'shop') for unlock pricing. */
async function liveListing(type) {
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
  if (type) {
    await Listing.updateOne({ _id: id }, { subcategoryKey: type, categoryKey: 'commercial' });
  }
  return id;
}

async function buyPack(tok, plan, outcome = 'success') {
  const start = await auth(request(app).post(`${API}/user/subscriptions/subscribe`), tok)
    .send({ plan })
    .expect(201);
  await auth(request(app).post(`${API}/payments/mock/${start.body.payment.tranId}/complete`), tok)
    .send({ outcome })
    .expect(200);
}
const dashboard = async (tok) =>
  (await auth(request(app).get(`${API}/user/dashboard`), tok).expect(200)).body;
const unlock = (id, tok) => auth(request(app).post(`${API}/listings/${id}/unlock`), tok);

describe('category packs on sale', () => {
  it('lists one pack per property type, grouped, with the saving over single unlocks', async () => {
    const res = await request(app).get(`${API}/user/subscriptions/plans`).expect(200);
    const packs = res.body.groups.flatMap((g) => g.packs);
    expect(packs).toHaveLength(16);
    const flat = packs.find((p) => p.categorySlug === 'apartment');
    expect(flat).toMatchObject({
      priceBdt: 199,
      unlockLimit: 5,
      validityDays: 30,
      singleUnlockBdt: 50,
      savingBdt: 51,
    });
    expect(packs.find((p) => p.categorySlug === 'digital_billboard').priceBdt).toBe(799);
    expect(packs.find((p) => p.categorySlug === 'manual_billboard').priceBdt).toBe(599);
    expect(res.body.groups.map((g) => g.key)).toEqual(
      expect.arrayContaining(['residential', 'commercial']),
    );
  });
});

describe('unlocking with a category pack', () => {
  it('unlocks free within its own type only, never twice, and falls back to paying', async () => {
    const flat = await liveListing();
    const shop = await liveListing('shop');
    const u = await signUp(app, { phone: '01812345678' });

    const before = await unlock(flat, u.token).expect(200);
    expect(before.body).toMatchObject({ needsPayment: true, reason: 'no_pack', priceBdt: 50 });

    await buyPack(u.token, 'apartment', 'failed');
    expect((await dashboard(u.token)).packs).toHaveLength(0);
    await buyPack(u.token, 'apartment');
    let d = await dashboard(u.token);
    expect(d.packs[0]).toMatchObject({
      categorySlug: 'apartment',
      unlockLimit: 5,
      usedUnlocks: 0,
      remainingUnlocks: 5,
      status: 'active',
    });

    const first = await unlock(flat, u.token).expect(200);
    expect(first.body).toMatchObject({
      unlocked: true,
      source: 'pack',
      chargedBdt: 0,
      pack: { remainingUnlocks: 4 },
    });
    const again = await unlock(flat, u.token).expect(200);
    expect(again.body).toMatchObject({ alreadyUnlocked: true, source: 'pack' });

    // A Flat pack never covers a Shop: pay once instead.
    const other = await unlock(shop, u.token).expect(200);
    expect(other.body).toMatchObject({
      needsPayment: true,
      reason: 'pack_other_category',
      priceBdt: 100,
    });

    d = await dashboard(u.token);
    expect(d.packs[0]).toMatchObject({ usedUnlocks: 1, remainingUnlocks: 4 });
    expect(d.stats).toEqual({ activePlans: 1, remainingUnlocks: 4, unlockedProperties: 1 });
    expect(d.unlocks[0]).toMatchObject({
      listingId: flat,
      source: 'pack',
      paidBdt: 0,
      categorySlug: 'apartment',
    });

    const page = await auth(request(app).get(`${API}/listings/${flat}`), u.token).expect(200);
    expect(page.body.listing.unlocked).toBe(true);
  });

  it('uses one unlock for simultaneous requests and marks a pack exhausted at its limit', async () => {
    const a = await liveListing();
    const b = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });
    await buyPack(u.token, 'apartment');

    const [r1, r2] = await Promise.all([unlock(a, u.token), unlock(a, u.token)]);
    expect([r1.body.alreadyUnlocked, r2.body.alreadyUnlocked].sort()).toEqual([false, true]);
    expect((await UserCategoryPack.findOne({ user: u.user.id }).lean()).usedUnlocks).toBe(1);
    expect(await Unlock.countDocuments({ user: u.user.id })).toBe(1);

    await UserCategoryPack.updateOne({ user: u.user.id }, { usedUnlocks: 4 });
    await unlock(b, u.token).expect(200);
    const pack = await UserCategoryPack.findOne({ user: u.user.id }).lean();
    expect(pack).toMatchObject({ usedUnlocks: 5, status: 'exhausted' });

    const c = await liveListing();
    const res = await unlock(c, u.token).expect(200);
    expect(res.body).toMatchObject({ needsPayment: true, reason: 'pack_exhausted' });
    expect((await dashboard(u.token)).packs[0]).toMatchObject({
      status: 'exhausted',
      remainingUnlocks: 0,
    });
  });

  it('uses the pack ending soonest, and stops at expiry', async () => {
    const a = await liveListing();
    const b = await liveListing();
    const u = await signUp(app, { phone: '01812345678' });
    await buyPack(u.token, 'apartment');
    await buyPack(u.token, 'apartment');
    const [p1, p2] = await UserCategoryPack.find({ user: u.user.id }).sort({ _id: 1 }).lean();
    await UserCategoryPack.updateOne(
      { _id: p2._id },
      { expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) },
    );
    await unlock(a, u.token).expect(200);
    expect((await UserCategoryPack.findById(p2._id).lean()).usedUnlocks).toBe(1);
    expect((await UserCategoryPack.findById(p1._id).lean()).usedUnlocks).toBe(0);

    await UserCategoryPack.updateMany({ user: u.user.id }, { expiresAt: new Date(Date.now() - 1) });
    const res = await unlock(b, u.token).expect(200);
    expect(res.body.needsPayment).toBe(true);
    expect(await expirePacks()).toBe(2);
    const d = await dashboard(u.token);
    expect(d.packs.every((p) => p.status === 'expired' && p.remainingUnlocks === 0)).toBe(true);
    expect(d.stats.activePlans).toBe(0);
  });

  it('keeps each dashboard private to its user', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    const v = await signUp(app, { phone: '01912345678' });
    await buyPack(u.token, 'bachelor');
    expect((await dashboard(v.token)).packs).toHaveLength(0);
    await request(app).get(`${API}/user/dashboard`).expect(401);
  });
});

describe('admin pack settings', () => {
  it('lets admins change a pack for future buyers only; admins cannot buy packs', async () => {
    const u = await signUp(app, { phone: '01812345678' });
    await buyPack(u.token, 'apartment'); // 5 unlocks

    const body = {
      name: 'Flat Starter Pack',
      priceBdt: 249,
      unlockLimit: 7,
      validityDays: 30,
      isActive: true,
      note: 'More unlocks per pack',
    };
    await auth(request(app).patch(`${API}/admin/category-packs/apartment`), u.token)
      .send(body)
      .expect(403);
    const res = await auth(request(app).patch(`${API}/admin/category-packs/apartment`), adminTok)
      .send(body)
      .expect(200);
    expect(res.body.pack).toMatchObject({ priceBdt: 249, unlockLimit: 7, sold: 1, activeNow: 1 });

    await buyPack(u.token, 'apartment');
    const limits = (await dashboard(u.token)).packs.map((p) => p.unlockLimit).sort();
    expect(limits).toEqual([5, 7]);

    await auth(request(app).post(`${API}/user/subscriptions/subscribe`), adminTok)
      .send({ plan: 'apartment' })
      .expect(403);
    const list = await auth(request(app).get(`${API}/admin/category-packs`), adminTok).expect(200);
    expect(list.body.packs).toHaveLength(16);
  });
});

describe('seeker purchases are for seeker accounts only (server-side)', () => {
  const expectSeekerOnly = (res, what) => {
    expect(res.body.error.code).toBe('SEEKER_ONLY');
    expect(res.body.error.message).toBe(`Only property seeker accounts can ${what}.`);
  };

  it('refuses packs and contact unlocks to owner and admin accounts, creating no payment', async () => {
    const id = await liveListing();
    const other = await signUp(app, { phone: '01712345679', accountType: 'owner' });
    for (const tok of [other.token, adminTok]) {
      expectSeekerOnly(
        await auth(request(app).post(`${API}/user/subscriptions/subscribe`), tok)
          .send({ plan: 'apartment' })
          .expect(403),
        'purchase seeker packs',
      );
      expectSeekerOnly(await unlock(id, tok).expect(403), 'unlock contact details');
      expectSeekerOnly(
        await auth(request(app).post(`${API}/payments/unlock/${id}`), tok).expect(403),
        'unlock contact details',
      );
      // The retired credit-plan route is guarded too.
      expectSeekerOnly(
        await auth(request(app).post(`${API}/subscriptions/subscribe`), tok)
          .send({ plan: 'basic' })
          .expect(403),
        'purchase seeker packs',
      );
    }
    expect(await Payment.countDocuments()).toBe(0);
    expect(await Unlock.countDocuments()).toBe(0);
    expect(await UserCategoryPack.countDocuments()).toBe(0);
  });

  it('still lets a seeker buy a pack and unlock', async () => {
    const id = await liveListing();
    const u = await signUp(app, { phone: '01912345678' });
    await buyPack(u.token, 'apartment');
    const res = await unlock(id, u.token).expect(200);
    expect(res.body).toMatchObject({ unlocked: true, source: 'pack' });
  });

  it("won't let an owner confirm a seeker payment created for them before the rule existed", async () => {
    const id = await liveListing();
    const other = await signUp(app, { phone: '01712345679', accountType: 'owner' });
    const tranIds = ['TPLEGACY000001', 'TLLEGACY000002'];
    await Payment.create([
      {
        tranId: tranIds[0],
        kind: 'category_pack',
        user: other.user.id,
        packSlug: 'apartment',
        amountBdt: 399,
        status: 'pending',
        provider: 'mock',
        pricingVersion: 1,
      },
      {
        tranId: tranIds[1],
        user: other.user.id,
        listing: id,
        subcategoryKey: 'apartment',
        amountBdt: 50,
        status: 'pending',
        provider: 'mock',
        pricingVersion: 1,
      },
    ]);
    for (const tranId of tranIds) {
      const res = await auth(
        request(app).post(`${API}/payments/mock/${tranId}/complete`),
        other.token,
      )
        .send({ outcome: 'success' })
        .expect(403);
      expect(res.body.error.code).toBe('SEEKER_ONLY');
    }
    expect(await Payment.countDocuments({ status: 'paid' })).toBe(0);
    expect(await UserCategoryPack.countDocuments()).toBe(0);
    expect(await Unlock.countDocuments()).toBe(0);
  });

  it('keeps owner plans and featured boosts closed to seeker accounts', async () => {
    const id = await liveListing();
    const u = await signUp(app, { phone: '01912345678' });
    await auth(request(app).post(`${API}/owner/subscription/subscribe`), u.token)
      .send({ plan: 'starter' })
      .expect(403);
    await auth(request(app).post(`${API}/owner/listings/${id}/feature`), u.token)
      .send({ plan: 'boost' })
      .expect(403);
    expect(await Payment.countDocuments()).toBe(0);
  });
});
