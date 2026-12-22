import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Payment } from '../src/modules/payments/payment.model.js';
import { User } from '../src/modules/users/user.model.js';
import { adminToken, makeApp, signUp } from './helpers.js';

const API = '/api/v1/admin/revenue';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

let app;
let adminTok;
let seeker;
let owner;
let n = 0;

/** A payment record as the gateway would leave it. */
function pay(kind, amountBdt, paidAt, { user = seeker, status = 'paid', ...extra } = {}) {
  n += 1;
  return Payment.create({
    tranId: `T${kind.slice(0, 3).toUpperCase()}${n}`,
    kind,
    user: user.user.id,
    amountBdt,
    pricingVersion: 1,
    provider: 'mock',
    status,
    paidAt: new Date(paidAt),
    ...(kind === 'unlock' || kind === 'featured'
      ? { listing: new mongoose.Types.ObjectId(), subcategoryKey: 'apartment' }
      : {}),
    ...extra,
  });
}

beforeEach(async () => {
  app = makeApp();
  ({ token: adminTok } = await adminToken());
  seeker = await signUp(app, { phone: '01812345678', name: 'Karim Seeker' });
  owner = await signUp(app, { phone: '01712345678', name: 'Rina Owner', accountType: 'owner' });

  // March 2026 (Bangladesh time).
  await pay('unlock', 50, '2026-03-02T06:00:00Z');
  await pay('category_pack', 199, '2026-03-05T06:00:00Z', { packSlug: 'apartment' });
  await pay('owner_subscription', 699, '2026-03-10T06:00:00Z', {
    user: owner,
    ownerPlanSlug: 'growth',
    ownerSubAction: 'subscribe',
  });
  // 10 Mar 19:00 UTC is 11 Mar 01:00 in Dhaka: it belongs to the 11th.
  await pay('featured', 99, '2026-03-10T19:00:00Z', { user: owner, featuredPlanSlug: 'boost' });
  await pay('unlock', 100, '2026-03-12T06:00:00Z', { status: 'refunded' });
  // Never counted: failed, pending, free.
  await pay('unlock', 50, '2026-03-12T07:00:00Z', { status: 'failed' });
  await pay('unlock', 50, '2026-03-12T08:00:00Z', { status: 'pending' });
  await pay('unlock', 0, '2026-03-12T09:00:00Z', { provider: 'free' });
  // February 2026, for the comparison.
  await pay('unlock', 50, '2026-02-10T06:00:00Z');
  await pay('owner_subscription', 299, '2026-02-11T06:00:00Z', {
    user: owner,
    ownerPlanSlug: 'starter',
    ownerSubAction: 'subscribe',
  });
});

describe('revenue reports', () => {
  it('is for admins only', async () => {
    await request(app).get(`${API}/summary`).expect(401);
    for (const tok of [seeker.token, owner.token]) {
      await auth(request(app).get(`${API}/summary`), tok).expect(403);
      await auth(request(app).get(`${API}/transactions`), tok).expect(403);
      await auth(request(app).get(`${API}/export`), tok).expect(403);
    }
  });

  it('sums every stream, tracks refunds and compares with the previous period', async () => {
    const res = await auth(
      request(app).get(`${API}/summary?period=monthly&from=2026-03-01&to=2026-03-31`),
      adminTok,
    ).expect(200);
    expect(res.body).toMatchObject({
      totalRevenue: 50 + 199 + 699 + 99 + 100,
      refunds: 100,
      netRevenue: 50 + 199 + 699 + 99,
      userRevenue: 50 + 199 + 100,
      ownerRevenue: 699 + 99,
      transactions: 5,
      bySource: {
        user_unlock: 150,
        user_subscription: 199,
        owner_subscription: 699,
        featured_addon: 99,
      },
    });
    // Previous 31 days (from 29 Jan) hold February's ৳349.
    expect(res.body.previous.totalRevenue).toBe(349);
    expect(res.body.change.totalRevenue).toBe(Math.round(((1147 - 349) / 349) * 1000) / 10);

    await auth(request(app).get(`${API}/summary?from=2026-03-01`), adminTok).expect(400);
    await auth(request(app).get(`${API}/summary?period=weekly`), adminTok).expect(400);
  });

  it('builds daily, monthly and yearly buckets in Bangladesh time', async () => {
    const daily = await auth(
      request(app).get(`${API}/chart?granularity=daily&from=2026-03-01&to=2026-03-31`),
      adminTok,
    ).expect(200);
    expect(daily.body.buckets).toHaveLength(31);
    const day = (k) => daily.body.buckets.find((b) => b.key === k);
    expect(day('2026-03-11')).toMatchObject({ label: '11 Mar', featuredAddon: 99, total: 99 });
    expect(day('2026-03-10').total).toBe(699);
    expect(day('2026-03-20').total).toBe(0);

    const monthly = await auth(
      request(app).get(`${API}/chart?granularity=monthly&from=2026-01-01&to=2026-03-31`),
      adminTok,
    ).expect(200);
    expect(monthly.body.buckets.map((b) => [b.label, b.total])).toEqual([
      ['Jan 2026', 0],
      ['Feb 2026', 349],
      ['Mar 2026', 1147],
    ]);

    const owners = await auth(
      request(app).get(
        `${API}/chart?granularity=yearly&from=2026-01-01&to=2026-12-31&source=owner_subscription`,
      ),
      adminTok,
    ).expect(200);
    expect(owners.body.buckets).toEqual([
      expect.objectContaining({
        label: '2026',
        total: 998,
        ownerSubscription: 998,
        userSingleUnlock: 0,
      }),
    ]);
  });

  it('lists the ledger with search and filters, newest first', async () => {
    const all = await auth(request(app).get(`${API}/transactions?limit=3`), adminTok).expect(200);
    expect(all.body.total).toBe(7);
    expect(all.body.items).toHaveLength(3);
    expect(all.body.items[0]).toMatchObject({
      amountBdt: 100,
      status: 'refunded',
      source: 'user_unlock',
      payer: { name: 'Karim Seeker', role: 'user', phone: '01812345678' },
    });

    const owners = await auth(request(app).get(`${API}/transactions?role=owner`), adminTok);
    expect(owners.body.total).toBe(3);
    expect(owners.body.items.every((i) => i.payer.role === 'owner')).toBe(true);
    expect(owners.body.items.map((i) => i.item)).toContain('Growth plan (subscribe)');

    const refunded = await auth(request(app).get(`${API}/transactions?status=refunded`), adminTok);
    expect(refunded.body).toMatchObject({ total: 1, totalAmountBdt: 100 });

    const byName = await auth(request(app).get(`${API}/transactions?search=rina`), adminTok);
    expect(byName.body.total).toBe(3);
    const byPhone = await auth(request(app).get(`${API}/transactions?search=1812345`), adminTok);
    expect(byPhone.body.total).toBe(4);
    const byId = await auth(
      request(app).get(`${API}/transactions?search=${all.body.items[0].tranId}`),
      adminTok,
    );
    expect(byId.body.total).toBe(1);
    const march = await auth(
      request(app).get(`${API}/transactions?from=2026-03-01&to=2026-03-31&source=featured_addon`),
      adminTok,
    );
    expect(march.body.total).toBe(1);
  });

  it('exports the filtered ledger as CSV, defusing spreadsheet formulas', async () => {
    await User.updateOne({ _id: seeker.user.id }, { name: '=HYPERLINK("x")' });
    const res = await auth(request(app).get(`${API}/export?role=user`), adminTok).expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    const lines = res.text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toContain('Transaction ID');
    expect(lines).toHaveLength(1 + 4);
    expect(res.text).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
