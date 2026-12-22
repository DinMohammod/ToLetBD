import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  CARRY_FORWARD_RATE,
  CREDIT_REFUND_REASONS,
  PAYMENT_STATUS,
  SUBSCRIPTION_FEATURES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_RULES,
  SUBSCRIPTION_STATUS as SS,
  carryForwardOf,
} from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { conflict, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { getPaymentProvider } from '../../providers/payment/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Subcategory } from '../catalog/catalog.model.js';
import { Listing } from '../listings/listing.model.js';
import { schedulePostUnlockCheck } from '../notifications/notification.service.js';
import { Payment, Unlock } from '../payments/payment.model.js';
import {
  finalizePayment,
  loadUnlockableListing,
  startUnlockPayment,
} from '../payments/payment.service.js';
import { getUnlockPrice, listPublicPrices } from '../pricing/pricing.service.js';
import { packCoverage, unlockWithPack } from '../categoryPacks/categoryPack.service.js';
import { User } from '../users/user.model.js';
import { CreditTransaction, SubscriptionPlan, UserSubscription } from './subscription.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Credit plans are replaced by category packs (decision 42): no new sales or renewals. Credit people
 * already hold still works until it expires. A switch only so the old credit tests keep running.
 */
export const creditPlans = { retired: true };
const tranIdFor = (prefix) =>
  `${prefix}${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

// ---------------------------------------------------------------- plans

/** Copies the plans from @pp/shared into the database on first start. Existing plans are kept. */
export async function ensureSubscriptionPlansSeeded() {
  await Promise.all(
    SUBSCRIPTION_PLANS.map((p) =>
      SubscriptionPlan.updateOne({ slug: p.slug }, { $setOnInsert: p }, { upsert: true }),
    ),
  );
}

const planView = (p) => ({
  slug: p.slug,
  name: p.name,
  priceBdt: p.priceBdt,
  creditBdt: p.creditBdt,
  bonusBdt: p.bonusBdt,
  validityDays: p.validityDays,
  prioritySupport: p.prioritySupport,
  isPopular: p.isPopular,
  support: p.support,
});

/** Plans plus the live unlock price of every property type, for the pricing page. */
export async function listPlans() {
  await ensureSubscriptionPlansSeeded();
  const [plans, prices] = await Promise.all([
    SubscriptionPlan.find({ isActive: true }).sort({ order: 1 }).lean(),
    listPublicPrices(),
  ]);
  const subs = await Subcategory.find({ key: inList(prices.map((p) => p.subcategoryKey)) })
    .select('key name')
    .lean();
  const names = new Map(subs.map((s) => [s.key, s.name]));
  return {
    plans: plans.map(planView),
    unlockPrices: prices.map((p) => ({
      subcategoryKey: p.subcategoryKey,
      categoryKey: p.categoryKey,
      name: names.get(p.subcategoryKey) ?? { en: p.subcategoryKey },
      amountBdt: p.amountBdt,
    })),
    features: SUBSCRIPTION_FEATURES,
    rules: SUBSCRIPTION_RULES,
    carryForwardRate: CARRY_FORWARD_RATE,
  };
}

// ---------------------------------------------------------------- the user's credit

/** The user's usable cycle: active and not past its 30 days. */
function usableSubscription(userId, { session, now = new Date() } = {}) {
  const q = UserSubscription.findOne({
    user: userId,
    status: SS.ACTIVE,
    expiresAt: mongoose.trusted({ $gt: now }),
  });
  return session ? q.session(session) : q;
}

const subscriptionView = (s, plan) =>
  s && {
    id: s._id.toString(),
    plan: plan ? planView(plan) : { slug: s.planSlug, name: s.planSlug },
    status: s.status,
    totalCredit: s.totalCredit,
    remainingCredit: s.remainingCredit,
    carryForwardCredit: s.carryForwardCredit,
    startedAt: s.startedAt,
    expiresAt: s.expiresAt,
    autoRenew: s.autoRenew,
    renewalFailureReason: s.renewalFailureReason ?? null,
  };

export async function getMySubscription(user) {
  const now = new Date();
  const [active, last, txs] = await Promise.all([
    usableSubscription(user._id, { now }).lean(),
    UserSubscription.findOne({ user: user._id }).sort({ startedAt: -1 }).lean(),
    CreditTransaction.find({ user: user._id }).sort({ createdAt: -1, _id: -1 }).limit(50).lean(),
  ]);
  const plans = await SubscriptionPlan.find({
    slug: inList([active?.planSlug, last?.planSlug].filter(Boolean)),
  }).lean();
  const planOf = (s) => s && plans.find((p) => p.slug === s.planSlug);
  const listings = await Listing.find({ _id: inList(txs.map((t) => t.listing).filter(Boolean)) })
    .select('title')
    .lean();
  const titles = new Map(listings.map((l) => [l._id.toString(), l.title]));
  return {
    subscription: subscriptionView(active, planOf(active)),
    // Shown when there is no active plan, e.g. "Your Standard plan ended on ...".
    lastSubscription: active ? null : subscriptionView(last, planOf(last)),
    history: txs.map((t) => ({
      id: t._id.toString(),
      type: t.type,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      note: t.note,
      listingId: t.listing ? t.listing.toString() : null,
      listingTitle: t.listing ? (titles.get(t.listing.toString()) ?? 'Property listing') : null,
      createdAt: t.createdAt,
    })),
  };
}

export async function setAutoRenew(user, { autoRenew }, req) {
  const sub = await UserSubscription.findOneAndUpdate(
    { user: user._id, status: SS.ACTIVE },
    { $set: { autoRenew } },
    { returnDocument: 'after' },
  ).lean();
  if (!sub) throw notFound('You have no active plan');
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.SUBSCRIPTION_AUTORENEW_CHANGED,
    targetType: 'user',
    targetId: user._id,
    meta: { autoRenew },
  });
  return getMySubscription(user);
}

// ---------------------------------------------------------------- buying and renewing

/** Starts a plan payment. The plan is activated only once the payment is confirmed. */
export async function startSubscription(user, { plan: slug }, req) {
  // Credit plans were replaced by category packs: no new purchases or renewals. Credit people
  // already hold keeps working until its 30 days end.
  if (creditPlans.retired) {
    throw conflict('Credit plans are no longer sold. Choose a category pack at /subscriptions.');
  }
  await ensureSubscriptionPlansSeeded();
  const plan = await SubscriptionPlan.findOne({ slug, isActive: true }).lean();
  if (!plan) throw notFound('This plan is not available');
  const env = getEnv();
  const tranId = tranIdFor('TS');
  const providerSession = await getPaymentProvider().initSession({
    tranId,
    amountBdt: plan.priceBdt,
    listingTitle: `ToLetBD ${plan.name} plan (30 days)`,
    user,
  });
  const payment = await Payment.create({
    tranId,
    kind: 'subscription',
    user: user._id,
    planSlug: plan.slug,
    amountBdt: plan.priceBdt,
    pricingVersion: 1,
    provider: env.PAYMENT_PROVIDER,
    status: PAYMENT_STATUS.PENDING,
    providerSessionKey: providerSession.providerSessionKey,
  });
  const current = await usableSubscription(user._id).lean();
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.SUBSCRIPTION_STARTED,
    targetType: 'payment',
    targetId: payment._id,
    meta: { plan: plan.slug, amountBdt: plan.priceBdt, renewal: Boolean(current) },
  });
  return {
    payment: {
      tranId: payment.tranId,
      amountBdt: payment.amountBdt,
      currency: payment.currency,
      status: payment.status,
      provider: payment.provider,
    },
    renewal: Boolean(current),
    gatewayUrl: providerSession.gatewayUrl,
  };
}

/**
 * Called by finalizePayment, inside its transaction, once a plan payment is confirmed paid.
 * Renewing while a cycle is active ends that cycle: 25% of its unused credit (rounded down) carries
 * into the new one and the rest expires. Every step is written to the credit ledger.
 */
export async function activateSubscriptionFromPayment(payment, session, now = new Date()) {
  const plan = await SubscriptionPlan.findOne({ slug: payment.planSlug }).session(session).lean();
  if (!plan) throw notFound('Plan not found');
  const prev = await UserSubscription.findOne({ user: payment.user, status: SS.ACTIVE }).session(
    session,
  );

  let carry = 0;
  if (prev) {
    carry = carryForwardOf(prev.remainingCredit);
    if (prev.remainingCredit > 0) {
      await CreditTransaction.create(
        [
          {
            user: payment.user,
            subscription: prev._id,
            type: 'expire',
            amount: -prev.remainingCredit,
            balanceAfter: 0,
            note: `Cycle ended by renewal. ৳${carry} (25%) carried forward.`,
          },
        ],
        { session },
      );
    }
    await UserSubscription.updateOne(
      { _id: prev._id },
      { $set: { status: SS.EXPIRED, remainingCredit: 0, endedAt: now } },
      { session },
    );
  }

  const total = plan.creditBdt + carry;
  const [sub] = await UserSubscription.create(
    [
      {
        user: payment.user,
        plan: plan._id,
        planSlug: plan.slug,
        payment: payment._id,
        totalCredit: total,
        remainingCredit: total,
        carryForwardCredit: carry,
        startedAt: now,
        expiresAt: new Date(now.getTime() + plan.validityDays * DAY_MS),
        autoRenew: prev ? prev.autoRenew : true,
      },
    ],
    { session },
  );
  if (carry > 0) {
    await CreditTransaction.create(
      [
        {
          user: payment.user,
          subscription: sub._id,
          type: 'carry_forward',
          amount: carry,
          balanceAfter: carry,
          note: '25% of unused credit from the previous month',
        },
      ],
      { session },
    );
  }
  await CreditTransaction.create(
    [
      {
        user: payment.user,
        subscription: sub._id,
        type: prev ? 'renewal' : 'purchase',
        amount: plan.creditBdt,
        balanceAfter: total,
        payment: payment._id,
        note: `${plan.name} plan: ৳${plan.priceBdt} paid, ৳${plan.creditBdt} credit`,
      },
    ],
    { session },
  );
  return sub;
}

// ---------------------------------------------------------------- unlocking with credit

/**
 * Unlocks a listing. Already unlocked: nothing is charged. Otherwise, with an active plan holding
 * enough credit, the unlock price is deducted atomically with the unlock and a ledger entry.
 * Without enough credit the answer says so (needsPayment) and the client offers a single unlock.
 */
export async function unlockListing(user, listingId, req) {
  const { listing, existingUnlock } = await loadUnlockableListing(user, listingId);
  const id = listing._id.toString();
  if (existingUnlock) {
    return {
      unlocked: true,
      alreadyUnlocked: true,
      source: existingUnlock.source ?? 'single',
      listingId: id,
    };
  }
  const price = await getUnlockPrice(listing.subcategoryKey);
  // Free property types never touch a pack or credit.
  if (price.amountBdt === 0) return startUnlockPayment(user, id, req);

  // 1. A category pack for this listing's own property type (never another type's pack).
  const byPack = await unlockWithPack(user, listing, price, req);
  if (byPack) return byPack;

  // 2. Credit from an old credit plan, while it lasts. 3. Otherwise a single payment.
  const sub = await usableSubscription(user._id).lean();
  if (!sub || sub.remainingCredit < price.amountBdt) {
    return {
      unlocked: false,
      needsPayment: true,
      reason: sub ? 'insufficient_credit' : await packCoverage(user._id, listing.subcategoryKey),
      priceBdt: price.amountBdt,
      remainingCredit: sub?.remainingCredit ?? null,
      listingId: id,
    };
  }

  let charged = false;
  let remaining = sub.remainingCredit;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      charged = false;
      const now = new Date();
      // Deduct only if the cycle is still active, unexpired and has enough credit right now.
      const updated = await UserSubscription.findOneAndUpdate(
        {
          _id: sub._id,
          status: SS.ACTIVE,
          expiresAt: mongoose.trusted({ $gt: now }),
          remainingCredit: mongoose.trusted({ $gte: price.amountBdt }),
        },
        { $inc: { remainingCredit: -price.amountBdt } },
        { returnDocument: 'after', session },
      );
      if (!updated) return;
      const [tx] = await CreditTransaction.create(
        [
          {
            user: user._id,
            subscription: sub._id,
            type: 'unlock_deduct',
            amount: -price.amountBdt,
            balanceAfter: updated.remainingCredit,
            listing: listing._id,
          },
        ],
        { session },
      );
      // The unique (user, listing) index makes a second, simultaneous unlock fail here, which
      // rolls back the deduction above: nobody is charged twice.
      await Unlock.create(
        [
          {
            user: user._id,
            listing: listing._id,
            amountBdt: price.amountBdt,
            source: 'credit',
            creditTransaction: tx._id,
            pricingVersion: price.version,
          },
        ],
        { session },
      );
      charged = true;
      remaining = updated.remainingCredit;
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  } finally {
    await session.endSession();
  }

  const unlock = await Unlock.findOne({ user: user._id, listing: listing._id }).lean();
  if (!charged) {
    if (unlock)
      return { unlocked: true, alreadyUnlocked: true, source: unlock.source, listingId: id };
    // The credit ran out or the cycle ended between the check and the deduction.
    const fresh = await usableSubscription(user._id).lean();
    return {
      unlocked: false,
      needsPayment: true,
      reason: fresh ? 'insufficient_credit' : 'no_subscription',
      priceBdt: price.amountBdt,
      remainingCredit: fresh?.remainingCredit ?? null,
      listingId: id,
    };
  }
  await schedulePostUnlockCheck({
    ownerId: listing.owner,
    listingId: listing._id,
    unlockId: unlock._id,
  }).catch(() => {});
  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.CREDIT_UNLOCK,
    targetType: 'listing',
    targetId: listing._id,
    meta: { amountBdt: price.amountBdt, remainingCredit: remaining },
  });
  return {
    unlocked: true,
    alreadyUnlocked: false,
    source: 'credit',
    chargedBdt: price.amountBdt,
    remainingCredit: remaining,
    listingId: id,
  };
}

// ---------------------------------------------------------------- admin refund

/**
 * Gives back the credit spent on one unlock (wrong charge, verified fake listing, wrong contact).
 * At most once per unlock, only for credit unlocks, and only into an active plan: expired credit is
 * never paid out as cash.
 */
export async function refundCredit({ userId, listingId, reason, note, amountBdt }, req) {
  const user = oid(userId);
  const listing = oid(listingId);
  const unlock = await Unlock.findOne({ user, listing }).lean();
  if (!unlock) throw notFound('This user has not unlocked that listing');
  if (unlock.source !== 'credit') {
    throw conflict('Only unlocks paid with plan credit can be refunded as credit');
  }
  if (unlock.refundedAt) throw conflict('This unlock was already refunded');
  const amount = amountBdt ?? unlock.amountBdt;
  if (amount > unlock.amountBdt) {
    throw conflict(`A refund can be at most what the unlock cost (৳${unlock.amountBdt})`);
  }
  const sub = await usableSubscription(user).lean();
  if (!sub) {
    throw conflict(
      'The user has no active plan to receive credit. Expired credit is never refunded as cash.',
    );
  }

  let balance = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      balance = null;
      const marked = await Unlock.updateOne(
        { _id: unlock._id, refundedAt: null },
        { $set: { refundedAt: new Date() } },
        { session },
      );
      if (!marked.modifiedCount) return;
      const updated = await UserSubscription.findOneAndUpdate(
        { _id: sub._id, status: SS.ACTIVE },
        { $inc: { remainingCredit: amount } },
        { returnDocument: 'after', session },
      );
      if (!updated) throw conflict('The user’s plan just ended. Try again.');
      await CreditTransaction.create(
        [
          {
            user,
            subscription: sub._id,
            type: 'refund',
            amount,
            balanceAfter: updated.remainingCredit,
            listing,
            note: `${CREDIT_REFUND_REASONS[reason]}: ${note}`,
            by: req.user._id,
          },
        ],
        { session },
      );
      balance = updated.remainingCredit;
    });
  } finally {
    await session.endSession();
  }
  if (balance === null) throw conflict('This unlock was already refunded');
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.CREDIT_REFUNDED,
    targetType: 'user',
    targetId: user,
    meta: { listingId, amountBdt: amount, reason },
  });
  return { refundedBdt: amount, remainingCredit: balance };
}

// ---------------------------------------------------------------- end of cycle (job)

async function expireCycle(sub, reason, now) {
  const done = await UserSubscription.findOneAndUpdate(
    { _id: sub._id, status: SS.ACTIVE },
    {
      $set: {
        status: SS.EXPIRED,
        remainingCredit: 0,
        endedAt: now,
        ...(reason ? { renewalFailureReason: reason } : {}),
      },
    },
  ).lean();
  if (!done) return;
  if (done.remainingCredit > 0) {
    await CreditTransaction.create({
      user: done.user,
      subscription: done._id,
      type: 'expire',
      amount: -done.remainingCredit,
      balanceAfter: 0,
      note: reason ? `Plan ended: ${reason}` : 'Plan ended after 30 days',
    });
  }
  await audit(null, {
    actorId: done.user,
    action: AUDIT_ACTIONS.SUBSCRIPTION_EXPIRED,
    targetType: 'user',
    targetId: done.user,
    meta: { plan: done.planSlug, expiredCredit: done.remainingCredit, reason: reason ?? null },
  });
}

/**
 * Tries the automatic renewal of one ended cycle. Needs a gateway that can charge a saved payment
 * method (provider.chargeRecurring). When it can't, or the charge fails, no credit is added and the
 * cycle simply expires.
 */
async function tryAutoRenew(sub) {
  const provider = getPaymentProvider();
  const plan = await SubscriptionPlan.findOne({ slug: sub.planSlug, isActive: true }).lean();
  if (!plan) return 'the plan is no longer offered';
  if (typeof provider.chargeRecurring !== 'function') {
    return 'automatic renewal needs a saved payment method, which this payment gateway does not support yet';
  }
  const user = await User.findById(sub.user).select('name email phone').lean();
  const payment = await Payment.create({
    tranId: tranIdFor('TR'),
    kind: 'subscription',
    autoRenewal: true,
    user: sub.user,
    planSlug: plan.slug,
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
  return charge?.reason || 'the renewal payment failed';
}

/**
 * Handles cycles past their 30 days: auto-renews them when switched on (carrying 25% forward),
 * otherwise, or when renewal fails, expires them. Each cycle is claimed once, so two servers never
 * renew the same plan twice. Runs every minute; returns how many cycles it handled.
 */
export async function runSubscriptionRenewals(now = new Date()) {
  let handled = 0;
  for (let i = 0; i < 50; i += 1) {
    const sub = await UserSubscription.findOneAndUpdate(
      {
        status: SS.ACTIVE,
        expiresAt: mongoose.trusted({ $lte: now }),
        renewalHandledAt: null,
      },
      { $set: { renewalHandledAt: now } },
      { sort: { expiresAt: 1 }, returnDocument: 'after' },
    ).lean();
    if (!sub) break;
    handled += 1;
    try {
      const failure =
        sub.autoRenew && !creditPlans.retired
          ? await tryAutoRenew(sub)
          : creditPlans.retired
            ? 'credit plans were replaced by category packs'
            : 'auto-renew is off';
      // A successful renewal already ended this cycle (carry-forward); otherwise expire it now.
      if (failure) await expireCycle(sub, sub.autoRenew ? failure : null, now);
    } catch (err) {
      logger.error({ err, subscription: sub._id.toString() }, 'Subscription renewal failed');
      await expireCycle(sub, 'renewal error', now);
    }
  }
  return handled;
}

export function startSubscriptionJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await runSubscriptionRenewals();
      if (n) logger.info({ count: n }, 'Subscription cycles handled');
    } catch (err) {
      logger.error({ err }, 'Subscription job failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, 60 * 1000);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
