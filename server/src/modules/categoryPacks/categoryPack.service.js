import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { CATEGORY_PACKS, CATEGORY_PACK_RULES, PAYMENT_STATUS } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { SEEKER_ONLY_MESSAGES, isSeekerAccount, seekerOnly } from '../../lib/roles.js';
import { logger } from '../../lib/logger.js';
import { getPaymentProvider } from '../../providers/payment/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { describeLocation } from '../locations/location.service.js';
import { schedulePostUnlockCheck } from '../notifications/notification.service.js';
import { Payment, Unlock } from '../payments/payment.model.js';
import { listPublicPrices } from '../pricing/pricing.service.js';
import { CategoryPackPlan, UserCategoryPack } from './categoryPack.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const DAY_MS = 24 * 60 * 60 * 1000;

async function typeNames() {
  const subs = await Subcategory.find().select('key name categoryKey').lean();
  return new Map(subs.map((s) => [s.key, s]));
}
const labelOf = (types, slug) => types.get(slug)?.name?.en ?? slug;
/** The property type's { en, bn } name, so the app can show it in the chosen language. */
const nameOf = (types, slug) => types.get(slug)?.name ?? null;

/** Copies the packs from @pp/shared on first start, named after each property type. */
export async function ensurePacksSeeded() {
  const types = await typeNames();
  await Promise.all(
    CATEGORY_PACKS.map((p) =>
      CategoryPackPlan.updateOne(
        { categorySlug: p.categorySlug },
        { $setOnInsert: { ...p, name: `${labelOf(types, p.categorySlug)} Pack` } },
        { upsert: true },
      ),
    ),
  );
}

// ---------------------------------------------------------------- plans

/** Packs on sale, with each type's single unlock price and the saving, grouped by category. */
export async function listPackPlans() {
  await ensurePacksSeeded();
  const [plans, prices, types, cats] = await Promise.all([
    CategoryPackPlan.find({ isActive: true }).lean(),
    listPublicPrices(),
    typeNames(),
    Category.find({ active: true }).select('key name order').sort({ order: 1 }).lean(),
  ]);
  const single = new Map(prices.map((p) => [p.subcategoryKey, p.amountBdt]));
  const visible = new Set(prices.map((p) => p.subcategoryKey)); // switched-on types only
  const items = plans
    .filter((p) => visible.has(p.categorySlug))
    .map((p) => {
      const singlePrice = single.get(p.categorySlug) ?? 0;
      const fullPrice = singlePrice * p.unlockLimit;
      return {
        categorySlug: p.categorySlug,
        categoryLabel: labelOf(types, p.categorySlug),
        categoryName: nameOf(types, p.categorySlug),
        group: types.get(p.categorySlug)?.categoryKey ?? 'other',
        name: p.name,
        priceBdt: p.priceBdt,
        unlockLimit: p.unlockLimit,
        validityDays: p.validityDays,
        singleUnlockBdt: singlePrice,
        savingBdt: Math.max(0, fullPrice - p.priceBdt),
      };
    });
  return {
    groups: cats
      .map((c) => ({
        key: c.key,
        name: c.name,
        packs: items.filter((i) => i.group === c.key),
      }))
      .filter((g) => g.packs.length),
    rules: CATEGORY_PACK_RULES,
  };
}

// ---------------------------------------------------------------- buying

export async function buyPack(user, { plan: slug }, req) {
  // Also checked on the route; kept here so no other caller can sell a pack to a non-seeker.
  if (!isSeekerAccount(user)) throw seekerOnly(SEEKER_ONLY_MESSAGES.packs);
  await ensurePacksSeeded();
  const plan = await CategoryPackPlan.findOne({ categorySlug: slug, isActive: true }).lean();
  if (!plan) throw notFound('This pack is not available');
  const tranId = `TP${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const session = await getPaymentProvider().initSession({
    tranId,
    amountBdt: plan.priceBdt,
    listingTitle: `${plan.name}: ${plan.unlockLimit} unlocks, ${plan.validityDays} days`,
    user,
  });
  const payment = await Payment.create({
    tranId,
    kind: 'category_pack',
    user: user._id,
    packSlug: plan.categorySlug,
    amountBdt: plan.priceBdt,
    pricingVersion: 1,
    provider: getEnv().PAYMENT_PROVIDER,
    status: PAYMENT_STATUS.PENDING,
    providerSessionKey: session.providerSessionKey,
  });
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PACK_PAYMENT_STARTED,
    targetType: 'payment',
    targetId: payment._id,
    meta: { pack: plan.categorySlug, amountBdt: plan.priceBdt },
  });
  return {
    payment: {
      tranId,
      amountBdt: plan.priceBdt,
      status: payment.status,
      provider: payment.provider,
    },
    gatewayUrl: session.gatewayUrl,
  };
}

/** Called by finalizePayment inside its transaction once a pack payment is confirmed. */
export async function activatePackFromPayment(payment, session, now = new Date()) {
  const plan = await CategoryPackPlan.findOne({ categorySlug: payment.packSlug })
    .session(session)
    .lean();
  if (!plan) throw notFound('Pack not found');
  await UserCategoryPack.create(
    [
      {
        user: payment.user,
        plan: plan._id,
        categorySlug: plan.categorySlug,
        name: plan.name,
        priceBdt: payment.amountBdt,
        unlockLimit: plan.unlockLimit,
        payment: payment._id,
        startedAt: now,
        expiresAt: new Date(now.getTime() + plan.validityDays * DAY_MS),
      },
    ],
    { session },
  );
}

// ---------------------------------------------------------------- unlocking with a pack

/**
 * Unlocks `listing` with a pack for the listing's own property type, if the user has one with an
 * unlock left. Returns the result, or null when no pack covers it. The use of an unlock and the
 * unlock itself are saved together; the unique (user, listing) unlock index makes a duplicate
 * request roll back, so it never uses two unlocks.
 */
export async function unlockWithPack(user, listing, price, req) {
  const slug = listing.subcategoryKey;
  let used = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      used = null;
      const now = new Date();
      const pack = await UserCategoryPack.findOneAndUpdate(
        {
          user: user._id,
          categorySlug: slug,
          status: 'active',
          expiresAt: mongoose.trusted({ $gt: now }),
          $expr: mongoose.trusted({ $lt: ['$usedUnlocks', '$unlockLimit'] }),
        },
        { $inc: { usedUnlocks: 1 } },
        { sort: { expiresAt: 1 }, returnDocument: 'after', session },
      );
      if (!pack) return;
      if (pack.usedUnlocks >= pack.unlockLimit) {
        await UserCategoryPack.updateOne(
          { _id: pack._id },
          { $set: { status: 'exhausted' } },
          { session },
        );
      }
      await Unlock.create(
        [
          {
            user: user._id,
            listing: listing._id,
            amountBdt: 0,
            source: 'pack',
            categoryPack: pack._id,
            categorySlug: slug,
            pricingVersion: price.version,
          },
        ],
        { session },
      );
      used = pack;
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  } finally {
    await session.endSession();
  }
  if (!used) {
    // A simultaneous request may have just unlocked it (this one was rolled back): say so,
    // rather than asking for payment.
    const done = await Unlock.findOne({ user: user._id, listing: listing._id }).lean();
    return done
      ? {
          unlocked: true,
          alreadyUnlocked: true,
          source: done.source ?? 'single',
          listingId: listing._id.toString(),
        }
      : null;
  }

  const unlock = await Unlock.findOne({ user: user._id, listing: listing._id }).lean();
  await schedulePostUnlockCheck({
    ownerId: listing.owner,
    listingId: listing._id,
    unlockId: unlock._id,
  }).catch(() => {});
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PACK_UNLOCK,
    targetType: 'listing',
    targetId: listing._id,
    meta: { pack: used._id.toString(), category: slug, used: used.usedUnlocks },
  });
  return {
    unlocked: true,
    alreadyUnlocked: false,
    source: 'pack',
    chargedBdt: 0,
    listingId: listing._id.toString(),
    pack: {
      id: used._id.toString(),
      name: used.name,
      categorySlug: slug,
      usedUnlocks: used.usedUnlocks,
      unlockLimit: used.unlockLimit,
      remainingUnlocks: used.unlockLimit - used.usedUnlocks,
    },
  };
}

/** Why no pack covered this listing, for the "pay once" message. */
export async function packCoverage(userId, categorySlug, now = new Date()) {
  const packs = await UserCategoryPack.find({
    user: userId,
    expiresAt: mongoose.trusted({ $gt: now }),
    status: inList(['active', 'exhausted']),
  })
    .select('categorySlug status')
    .lean();
  if (!packs.length) return 'no_pack';
  if (packs.some((p) => p.categorySlug === categorySlug)) return 'pack_exhausted';
  return 'pack_other_category';
}

// ---------------------------------------------------------------- dashboard

const packView = (p, types, now) => {
  const status = p.status === 'active' && p.expiresAt <= now ? 'expired' : p.status;
  return {
    id: p._id.toString(),
    name: p.name,
    categorySlug: p.categorySlug,
    categoryLabel: labelOf(types, p.categorySlug),
    categoryName: nameOf(types, p.categorySlug),
    unlockLimit: p.unlockLimit,
    usedUnlocks: p.usedUnlocks,
    remainingUnlocks: status === 'active' ? p.unlockLimit - p.usedUnlocks : 0,
    status,
    priceBdt: p.priceBdt,
    startedAt: p.startedAt,
    expiresAt: p.expiresAt,
  };
};

export async function getUserDashboard(user) {
  const now = new Date();
  const [packs, unlocks, types] = await Promise.all([
    UserCategoryPack.find({ user: user._id }).sort({ startedAt: -1 }).limit(100).lean(),
    Unlock.find({ user: user._id }).sort({ createdAt: -1 }).limit(200).lean(),
    typeNames(),
  ]);
  const listings = await Listing.find({ _id: inList(unlocks.map((u) => u.listing)) })
    .select('title subcategoryKey location availability photos')
    .lean();
  const byId = new Map(listings.map((l) => [l._id.toString(), l]));
  const packViews = packs.map((p) => packView(p, types, now));
  const active = packViews.filter((p) => p.status === 'active');
  return {
    stats: {
      activePlans: active.length,
      remainingUnlocks: active.reduce((n, p) => n + p.remainingUnlocks, 0),
      unlockedProperties: unlocks.length,
    },
    packs: packViews,
    unlocks: await Promise.all(
      unlocks.map(async (u) => {
        const l = byId.get(u.listing.toString());
        const slug = u.categorySlug ?? l?.subcategoryKey ?? null;
        return {
          id: u._id.toString(),
          listingId: u.listing.toString(),
          title: l?.title ?? 'Listing no longer available',
          categorySlug: slug,
          categoryLabel: slug ? labelOf(types, slug) : null,
          categoryName: slug ? nameOf(types, slug) : null,
          location: l ? await describeLocation(l.location?.key) : [],
          availability: l?.availability ?? null,
          cover: l?.photos?.[0]?.thumbUrl ?? null,
          source: u.source ?? 'single',
          paidBdt: u.amountBdt,
          unlockedAt: u.createdAt,
        };
      }),
    ),
  };
}

// ---------------------------------------------------------------- expiry (job)

/** Marks packs past their 30 days as expired. Unused unlocks are not refunded. */
export async function expirePacks(now = new Date()) {
  const res = await UserCategoryPack.updateMany(
    { status: inList(['active', 'exhausted']), expiresAt: mongoose.trusted({ $lte: now }) },
    { $set: { status: 'expired' } },
  );
  return res.modifiedCount;
}

export function startPackJob() {
  const tick = () =>
    expirePacks().catch((err) => logger.error({ err }, 'Category pack expiry failed'));
  const timer = setInterval(tick, 60 * 1000);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}

// ---------------------------------------------------------------- admin

export async function adminListPacks() {
  await ensurePacksSeeded();
  const now = new Date();
  const [plans, types, sold] = await Promise.all([
    CategoryPackPlan.find().lean(),
    typeNames(),
    UserCategoryPack.aggregate([
      {
        $group: {
          _id: '$categorySlug',
          sold: { $sum: 1 },
          active: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$status', 'active'] }, { $gt: ['$expiresAt', now] }] },
                1,
                0,
              ],
            },
          },
          revenue: { $sum: '$priceBdt' },
        },
      },
    ]),
  ]);
  const stats = new Map(sold.map((s) => [s._id, s]));
  const order = CATEGORY_PACKS.map((p) => p.categorySlug);
  return plans
    .sort((a, b) => order.indexOf(a.categorySlug) - order.indexOf(b.categorySlug))
    .map((p) => ({
      categorySlug: p.categorySlug,
      categoryLabel: labelOf(types, p.categorySlug),
      categoryName: nameOf(types, p.categorySlug),
      group: types.get(p.categorySlug)?.categoryKey ?? 'other',
      name: p.name,
      priceBdt: p.priceBdt,
      unlockLimit: p.unlockLimit,
      validityDays: p.validityDays,
      isActive: p.isActive,
      sold: stats.get(p.categorySlug)?.sold ?? 0,
      activeNow: stats.get(p.categorySlug)?.active ?? 0,
      revenueBdt: stats.get(p.categorySlug)?.revenue ?? 0,
      history: [...(p.history ?? [])].reverse().slice(0, 5),
    }));
}

/** Changes a pack for future purchases; packs already bought keep their limit and dates. */
export async function adminUpdatePack(slug, { note, ...fields }, req) {
  const existing = await CategoryPackPlan.findOne({ categorySlug: slug }).lean();
  if (!existing) throw notFound('Pack not found');
  const changes = Object.fromEntries(
    Object.entries(fields)
      .filter(([k, v]) => existing[k] !== v)
      .map(([k, v]) => [k, { from: existing[k], to: v }]),
  );
  if (!Object.keys(changes).length) throw badRequest('Nothing changed');
  await CategoryPackPlan.updateOne(
    { categorySlug: slug },
    {
      $set: fields,
      $push: { history: { changes, note, changedBy: req.user._id, changedAt: new Date() } },
    },
  );
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PACK_PLAN_UPDATED,
    targetType: 'category_pack',
    targetId: slug,
    meta: { changes, note },
  });
  return (await adminListPacks()).find((p) => p.categorySlug === slug);
}
