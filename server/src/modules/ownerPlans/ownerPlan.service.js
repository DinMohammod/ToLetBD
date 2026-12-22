import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  AVAILABILITY,
  FEATURED_PLANS,
  FREE_OWNER_PLAN,
  LISTING_STATUS as S,
  OWNER_PLANS,
  OWNER_PLAN_RULES,
  PAYMENT_STATUS,
} from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { getPaymentProvider } from '../../providers/payment/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { Payment } from '../payments/payment.model.js';
import { finalizePayment } from '../payments/payment.service.js';
import { User } from '../users/user.model.js';
import {
  FeaturedListingAddon,
  OwnerSubscription,
  OwnerSubscriptionPlan,
  OwnerSubscriptionTransaction,
} from './ownerPlan.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const DAY_MS = 24 * 60 * 60 * 1000;
const tranIdFor = (prefix) =>
  `${prefix}${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
const featuredPlan = (slug) => FEATURED_PLANS.find((p) => p.slug === slug);

// ---------------------------------------------------------------- plans and the owner's current plan

export async function ensureOwnerPlansSeeded() {
  await Promise.all(
    OWNER_PLANS.map((p) =>
      OwnerSubscriptionPlan.updateOne({ slug: p.slug }, { $setOnInsert: p }, { upsert: true }),
    ),
  );
}

export const planView = (p) => ({
  id: p._id?.toString(),
  slug: p.slug,
  name: p.name,
  priceBdt: p.priceBdt,
  validityDays: p.validityDays,
  activeListingLimit: p.activeListingLimit,
  maxImagesPerListing: p.maxImagesPerListing,
  maxVideosPerListing: p.maxVideosPerListing,
  listingManagementLevel: p.listingManagementLevel,
  availabilityLevel: p.availabilityLevel,
  visitRequestMgmt: p.visitRequestMgmt,
  leadAnalyticsLevel: p.leadAnalyticsLevel,
  listingPerformanceLevel: p.listingPerformanceLevel,
  maxManagers: p.maxManagers,
  prioritySupport: p.prioritySupport,
  bulkManagement: Boolean(p.bulkManagement),
  advancedReporting: Boolean(p.advancedReporting),
  isActive: p.isActive,
});

async function planBySlug(slug) {
  await ensureOwnerPlansSeeded();
  return OwnerSubscriptionPlan.findOne({ slug }).lean();
}

/** The owner's paid cycle, if one is active and unexpired. */
function activeCycle(ownerId, { session, now = new Date() } = {}) {
  const q = OwnerSubscription.findOne({
    owner: ownerId,
    status: 'active',
    expiresAt: mongoose.trusted({ $gt: now }),
  });
  return session ? q.session(session) : q;
}

/** The plan whose limits apply right now: the active paid plan, otherwise Free. */
export async function currentPlanFor(ownerId) {
  const cycle = await activeCycle(ownerId).lean();
  const plan = cycle
    ? await OwnerSubscriptionPlan.findById(cycle.plan).lean()
    : await planBySlug(FREE_OWNER_PLAN);
  return { plan, cycle };
}

// ---------------------------------------------------------------- limits

/**
 * Listings using a live slot: published or waiting for review, and not rented. Counting the ones
 * waiting for review stops an owner from sending more listings for review than their plan allows.
 */
export function countUsedSlots(ownerId, { excludeId } = {}) {
  return Listing.countDocuments({
    owner: ownerId,
    status: inList([S.PUBLISHED, S.PENDING]),
    availability: mongoose.trusted({ $ne: AVAILABILITY.RENTED }),
    ...(excludeId ? { _id: mongoose.trusted({ $ne: excludeId }) } : {}),
  });
}

/** Throws 403 when one more live listing would go over the owner's plan. */
export async function assertListingSlot(ownerId, listingId) {
  const { plan } = await currentPlanFor(ownerId);
  const used = await countUsedSlots(ownerId, { excludeId: listingId });
  if (used >= plan.activeListingLimit) {
    throw forbidden(
      `Your ${plan.name} plan allows ${plan.activeListingLimit} active ${plan.activeListingLimit === 1 ? 'listing' : 'listings'}. Upgrade your plan, or mark a listing rented or hide it first.`,
      'PLAN_LIMIT_REACHED',
    );
  }
}

/** Photo limit per listing on the owner's plan. */
export async function maxImagesFor(ownerId) {
  return (await currentPlanFor(ownerId)).plan.maxImagesPerListing;
}

/**
 * Keeps at most `limit` listings live: the newest published stay, the rest are unpublished (hidden
 * with reason "plan_limit"). Nothing is deleted; the owner can show them again on a bigger plan.
 */
export async function enforceActiveLimit(ownerId, limit) {
  const live = await Listing.find({
    owner: ownerId,
    status: S.PUBLISHED,
    availability: mongoose.trusted({ $ne: AVAILABILITY.RENTED }),
  })
    .sort({ publishedAt: -1, _id: -1 })
    .select('_id')
    .lean();
  const excess = live.slice(limit).map((l) => l._id);
  if (excess.length) {
    await Listing.updateMany(
      { _id: inList(excess), status: S.PUBLISHED },
      { $set: { status: S.ARCHIVED, hiddenReason: 'plan_limit' } },
    );
  }
  return excess.length;
}

// ---------------------------------------------------------------- owner view

const txView = (t) => ({
  id: t._id.toString(),
  type: t.type,
  planSlug: t.planSlug ?? null,
  amountBdt: t.amountBdt,
  status: t.status,
  note: t.note,
  createdAt: t.createdAt,
});

export async function listOwnerPlans() {
  await ensureOwnerPlansSeeded();
  const plans = await OwnerSubscriptionPlan.find({ isActive: true }).sort({ order: 1 }).lean();
  return { plans: plans.map(planView), featuredPlans: FEATURED_PLANS, rules: OWNER_PLAN_RULES };
}

export async function getMyOwnerPlan(user) {
  const { plan, cycle } = await currentPlanFor(user._id);
  const [used, hiddenByPlan, txs, featured] = await Promise.all([
    countUsedSlots(user._id),
    Listing.countDocuments({ owner: user._id, status: S.ARCHIVED, hiddenReason: 'plan_limit' }),
    OwnerSubscriptionTransaction.find({ owner: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    FeaturedListingAddon.find({ owner: user._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const titles = new Map(
    (
      await Listing.find({ _id: inList(featured.map((f) => f.listing)) })
        .select('title')
        .lean()
    ).map((l) => [l._id.toString(), l.title]),
  );
  return {
    plan: planView(plan),
    cycle: cycle
      ? {
          id: cycle._id.toString(),
          startedAt: cycle.startedAt,
          expiresAt: cycle.expiresAt,
          autoRenew: cycle.autoRenew,
          cancelledAt: cycle.cancelledAt ?? null,
          scheduledDowngrade: cycle.scheduledDowngradeSlug ?? null,
          scheduledDowngradePaid: Boolean(cycle.scheduledDowngradePayment),
        }
      : null,
    usage: { activeListings: used, activeListingLimit: plan.activeListingLimit, hiddenByPlan },
    history: txs.map(txView),
    featured: featured.map((f) => ({
      id: f._id.toString(),
      listingId: f.listing.toString(),
      listingTitle: titles.get(f.listing.toString()) ?? 'Listing',
      planSlug: f.planSlug,
      priceBdt: f.priceBdt,
      startedAt: f.startedAt,
      expiresAt: f.expiresAt,
      status: f.status,
    })),
  };
}

// ---------------------------------------------------------------- buying: subscribe, upgrade, renew, downgrade

async function startOwnerPayment(user, { kind, amountBdt, title, extra }, req) {
  const env = getEnv();
  const tranId = tranIdFor(kind === 'featured' ? 'TF' : 'TO');
  const session = await getPaymentProvider().initSession({
    tranId,
    amountBdt,
    listingTitle: title,
    user,
  });
  const payment = await Payment.create({
    tranId,
    kind,
    user: user._id,
    amountBdt,
    pricingVersion: 1,
    provider: env.PAYMENT_PROVIDER,
    status: PAYMENT_STATUS.PENDING,
    providerSessionKey: session.providerSessionKey,
    ...extra,
  });
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.OWNER_PLAN_PAYMENT_STARTED,
    targetType: 'payment',
    targetId: payment._id,
    meta: { kind, amountBdt, ...extra, listing: extra.listing?.toString() },
  });
  return {
    payment: {
      tranId: payment.tranId,
      amountBdt: payment.amountBdt,
      status: payment.status,
      provider: payment.provider,
    },
    gatewayUrl: session.gatewayUrl,
  };
}

/** Subscribe (from Free), upgrade (bigger plan, starts now) or renew (same plan, adds 30 days). */
export async function subscribeOwner(user, { plan: slug }, req) {
  const target = await planBySlug(slug);
  if (!target || !target.isActive) throw notFound('This plan is not available');
  if (target.priceBdt === 0) {
    throw badRequest('Free needs no payment. To move to Free, schedule a downgrade or cancel.');
  }
  const { plan: current, cycle } = await currentPlanFor(user._id);
  let action = 'subscribe';
  if (cycle) {
    if (current.slug === target.slug) action = 'renewal';
    else if (target.priceBdt > current.priceBdt) action = 'upgrade';
    else throw conflict('That is a smaller plan. Schedule a downgrade instead.');
  }
  const res = await startOwnerPayment(
    user,
    {
      kind: 'owner_subscription',
      amountBdt: target.priceBdt,
      title: `ToLetBD ${target.name} owner plan (30 days)`,
      extra: { ownerPlanSlug: target.slug, ownerSubAction: action },
    },
    req,
  );
  return { ...res, action };
}

/**
 * Schedules a move to a smaller plan when the current 30 days end. Free needs no payment; a smaller
 * paid plan is paid now and starts then.
 */
export async function scheduleDowngrade(user, { plan: slug }, req) {
  const target = await planBySlug(slug);
  if (!target || !target.isActive) throw notFound('This plan is not available');
  const { plan: current, cycle } = await currentPlanFor(user._id);
  if (!cycle) throw conflict('You are on the Free plan already');
  if (target.priceBdt >= current.priceBdt) throw conflict('Pick a smaller plan to downgrade');
  if (cycle.scheduledDowngradeSlug) throw conflict('A downgrade is already scheduled');

  if (target.priceBdt === 0) {
    await OwnerSubscription.updateOne(
      { _id: cycle._id, status: 'active' },
      { $set: { scheduledDowngradePlan: target._id, scheduledDowngradeSlug: target.slug } },
    );
    await OwnerSubscriptionTransaction.create({
      owner: user._id,
      plan: target._id,
      planSlug: target.slug,
      subscription: cycle._id,
      type: 'downgrade',
      note: `Scheduled: moves to ${target.name} on ${cycle.expiresAt.toISOString().slice(0, 10)}`,
    });
    await audit(req, {
      actorId: user._id,
      action: AUDIT_ACTIONS.OWNER_PLAN_CHANGED,
      targetType: 'user',
      targetId: user._id,
      meta: { action: 'downgrade_scheduled', to: target.slug },
    });
    return { scheduled: true, plan: target.slug, startsAt: cycle.expiresAt };
  }
  const res = await startOwnerPayment(
    user,
    {
      kind: 'owner_subscription',
      amountBdt: target.priceBdt,
      title: `ToLetBD ${target.name} owner plan (from ${cycle.expiresAt.toISOString().slice(0, 10)})`,
      extra: { ownerPlanSlug: target.slug, ownerSubAction: 'downgrade' },
    },
    req,
  );
  return { ...res, action: 'downgrade', startsAt: cycle.expiresAt };
}

/** Stops renewal. The plan keeps working until its 30 days end, then the owner is on Free. */
export async function cancelOwnerPlan(user, req) {
  const { cycle } = await currentPlanFor(user._id);
  if (!cycle) throw conflict('You are on the Free plan');
  if (cycle.cancelledAt) throw conflict('This plan is already cancelled');
  await OwnerSubscription.updateOne(
    { _id: cycle._id },
    { $set: { autoRenew: false, cancelledAt: new Date() } },
  );
  await OwnerSubscriptionTransaction.create({
    owner: user._id,
    plan: cycle.plan,
    planSlug: cycle.planSlug,
    subscription: cycle._id,
    type: 'cancellation',
    note: cycle.scheduledDowngradePayment
      ? 'Renewal stopped. The downgrade you already paid for still starts at the end of this cycle.'
      : 'Renewal stopped. The plan stays until the end of this cycle, then Free.',
  });
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.OWNER_PLAN_CHANGED,
    targetType: 'user',
    targetId: user._id,
    meta: { action: 'cancelled', plan: cycle.planSlug },
  });
  return getMyOwnerPlan(user);
}

/**
 * Called by finalizePayment inside its transaction once an owner plan payment is confirmed.
 */
export async function activateOwnerPlanFromPayment(payment, session, now = new Date()) {
  const plan = await OwnerSubscriptionPlan.findOne({ slug: payment.ownerPlanSlug })
    .session(session)
    .lean();
  if (!plan) throw notFound('Plan not found');
  const owner = payment.user;
  const current = await OwnerSubscription.findOne({ owner, status: 'active' }).session(session);
  const action = payment.ownerSubAction;
  const end = (from) => new Date(from.getTime() + plan.validityDays * DAY_MS);
  let sub;
  let note = '';

  if (action === 'downgrade') {
    if (!current) throw conflict('There is no plan to downgrade from');
    current.scheduledDowngradePlan = plan._id;
    current.scheduledDowngradeSlug = plan.slug;
    current.scheduledDowngradePayment = payment._id;
    await current.save({ session });
    sub = current;
    note = `Paid; starts ${current.expiresAt.toISOString().slice(0, 10)}`;
  } else if (action === 'renewal' && current && current.planSlug === plan.slug) {
    // Same plan: 30 more days after the current end.
    current.expiresAt = end(current.expiresAt > now ? current.expiresAt : now);
    current.renewalHandledAt = null;
    current.cancelledAt = undefined;
    await current.save({ session });
    sub = current;
    note = `Extended to ${current.expiresAt.toISOString().slice(0, 10)}`;
  } else {
    // Subscribe, or upgrade: the new plan starts now. An upgrade ends the current cycle early.
    if (current) {
      current.status = 'expired';
      current.endedAt = now;
      current.endReason = `upgraded to ${plan.name}`;
      await current.save({ session });
      if (current.scheduledDowngradePayment) note = 'The scheduled downgrade was replaced.';
    }
    [sub] = await OwnerSubscription.create(
      [
        {
          owner,
          plan: plan._id,
          planSlug: plan.slug,
          startedAt: now,
          expiresAt: end(now),
          autoRenew: current?.autoRenew ?? false,
        },
      ],
      { session },
    );
  }
  await OwnerSubscriptionTransaction.create(
    [
      {
        owner,
        plan: plan._id,
        planSlug: plan.slug,
        subscription: sub._id,
        // A renewal whose old cycle had already gone starts a new one: record it as a subscribe.
        type: action === 'renewal' && sub !== current ? 'subscribe' : action,
        amountBdt: payment.amountBdt,
        status: 'paid',
        payment: payment._id,
        note,
      },
    ],
    { session },
  );
}

// ---------------------------------------------------------------- featured add-ons

export async function startFeatured(user, listingId, { plan: slug }, req) {
  const fp = featuredPlan(slug);
  const _id = oid(listingId);
  const listing = _id && (await Listing.findOne({ _id, owner: user._id }).lean());
  if (!listing) throw notFound('Listing not found');
  if (listing.status !== S.PUBLISHED) throw conflict('Only live listings can be featured');
  if (listing.availability === AVAILABILITY.RENTED) {
    throw conflict('This listing is marked rented. Mark it available to feature it.');
  }
  return startOwnerPayment(
    user,
    {
      kind: 'featured',
      amountBdt: fp.priceBdt,
      title: `Featured ${fp.name} (${fp.durationDays} days): ${listing.title}`,
      extra: { listing: listing._id, featuredPlanSlug: fp.slug },
    },
    req,
  );
}

/** Called by finalizePayment inside its transaction: adds the boost after any running one. */
export async function activateFeaturedFromPayment(payment, session, now = new Date()) {
  const fp = featuredPlan(payment.featuredPlanSlug);
  const listing = await Listing.findById(payment.listing).session(session).select('featuredUntil');
  if (!listing) throw notFound('Listing not found');
  const start = listing.featuredUntil && listing.featuredUntil > now ? listing.featuredUntil : now;
  const expiresAt = new Date(start.getTime() + fp.durationDays * DAY_MS);
  await FeaturedListingAddon.create(
    [
      {
        listing: listing._id,
        owner: payment.user,
        planSlug: fp.slug,
        priceBdt: payment.amountBdt,
        payment: payment._id,
        startedAt: start,
        expiresAt,
      },
    ],
    { session },
  );
  await Listing.updateOne(
    { _id: listing._id },
    { $set: { featuredUntil: expiresAt } },
    { session },
  );
}

// ---------------------------------------------------------------- end of cycle (job)

async function moveToFree(sub, reason, now) {
  const done = await OwnerSubscription.findOneAndUpdate(
    { _id: sub._id, status: 'active' },
    { $set: { status: 'expired', endedAt: now, endReason: reason } },
  ).lean();
  if (!done) return;
  const free = await planBySlug(FREE_OWNER_PLAN);
  const hidden = await enforceActiveLimit(done.owner, free.activeListingLimit);
  await audit(null, {
    actorId: done.owner,
    action: AUDIT_ACTIONS.OWNER_PLAN_CHANGED,
    targetType: 'user',
    targetId: done.owner,
    meta: { action: 'expired_to_free', plan: done.planSlug, reason, unpublished: hidden },
  });
}

async function startScheduled(sub, now) {
  const plan = await OwnerSubscriptionPlan.findById(sub.scheduledDowngradePlan).lean();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await OwnerSubscription.updateOne(
        { _id: sub._id, status: 'active' },
        { $set: { status: 'expired', endedAt: now, endReason: `downgraded to ${plan.name}` } },
        { session },
      );
      const [next] = await OwnerSubscription.create(
        [
          {
            owner: sub.owner,
            plan: plan._id,
            planSlug: plan.slug,
            startedAt: now,
            expiresAt: new Date(now.getTime() + plan.validityDays * DAY_MS),
            autoRenew: sub.autoRenew && !sub.cancelledAt,
          },
        ],
        { session },
      );
      await OwnerSubscriptionTransaction.create(
        [
          {
            owner: sub.owner,
            plan: plan._id,
            planSlug: plan.slug,
            subscription: next._id,
            type: 'downgrade',
            amountBdt: 0,
            status: 'paid',
            payment: sub.scheduledDowngradePayment,
            note: `${plan.name} started (paid earlier)`,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  await enforceActiveLimit(sub.owner, plan.activeListingLimit);
}

async function tryAutoRenew(sub) {
  const provider = getPaymentProvider();
  const plan = await OwnerSubscriptionPlan.findById(sub.plan).lean();
  if (!plan?.isActive) return 'the plan is no longer offered';
  if (typeof provider.chargeRecurring !== 'function') {
    return 'automatic renewal needs a saved payment method, which this payment gateway does not support yet';
  }
  const user = await User.findById(sub.owner).select('name email phone').lean();
  const payment = await Payment.create({
    tranId: tranIdFor('TOR'),
    kind: 'owner_subscription',
    autoRenewal: true,
    user: sub.owner,
    ownerPlanSlug: plan.slug,
    ownerSubAction: 'renewal',
    amountBdt: plan.priceBdt,
    pricingVersion: 1,
    provider: getEnv().PAYMENT_PROVIDER,
    status: PAYMENT_STATUS.PENDING,
  });
  let charge;
  try {
    charge = await provider.chargeRecurring({
      tranId: payment.tranId,
      amountBdt: plan.priceBdt,
      user,
    });
  } catch (err) {
    charge = { ok: false, reason: err.message };
  }
  const res = await finalizePayment(
    {
      tranId: payment.tranId,
      outcome: charge?.ok ? 'success' : 'failed',
      failureReason: charge?.ok ? undefined : charge?.reason || 'Renewal payment failed',
      gatewayConfirmed: Boolean(charge?.ok),
    },
    null,
  );
  if (res.status === PAYMENT_STATUS.PAID) return null;
  await OwnerSubscriptionTransaction.create({
    owner: sub.owner,
    plan: plan._id,
    planSlug: plan.slug,
    subscription: sub._id,
    type: 'renewal',
    amountBdt: plan.priceBdt,
    status: 'failed',
    payment: payment._id,
    note: charge?.reason || 'Renewal payment failed',
  });
  return charge?.reason || 'the renewal payment failed';
}

/**
 * Every minute: ends owner cycles past their 30 days (start a paid downgrade, auto-renew, or move to
 * Free and unpublish listings over the Free limit), and ends featured boosts that have run out.
 */
export async function runOwnerPlanJob(now = new Date()) {
  let handled = 0;
  for (let i = 0; i < 50; i += 1) {
    const sub = await OwnerSubscription.findOneAndUpdate(
      { status: 'active', expiresAt: mongoose.trusted({ $lte: now }), renewalHandledAt: null },
      { $set: { renewalHandledAt: now } },
      { sort: { expiresAt: 1 }, returnDocument: 'after' },
    ).lean();
    if (!sub) break;
    handled += 1;
    try {
      if (sub.scheduledDowngradePayment) {
        await startScheduled(sub, now);
      } else if (sub.scheduledDowngradeSlug === FREE_OWNER_PLAN) {
        await moveToFree(sub, 'downgraded to Free', now);
      } else if (sub.autoRenew && !sub.cancelledAt) {
        const failure = await tryAutoRenew(sub);
        if (failure) await moveToFree(sub, `renewal failed: ${failure}`, now);
      } else {
        await moveToFree(sub, sub.cancelledAt ? 'cancelled' : 'ended after 30 days', now);
      }
    } catch (err) {
      logger.error({ err, subscription: sub._id.toString() }, 'Owner plan cycle failed');
      await moveToFree(sub, 'renewal error', now);
    }
  }
  await FeaturedListingAddon.updateMany(
    { status: 'active', expiresAt: mongoose.trusted({ $lte: now }) },
    { $set: { status: 'expired' } },
  );
  await Listing.updateMany(
    { featuredUntil: mongoose.trusted({ $lte: now }) },
    { $set: { featuredUntil: null } },
  );
  return handled;
}

export function startOwnerPlanJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await runOwnerPlanJob();
      if (n) logger.info({ count: n }, 'Owner plan cycles handled');
    } catch (err) {
      logger.error({ err }, 'Owner plan job failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, 60 * 1000);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
