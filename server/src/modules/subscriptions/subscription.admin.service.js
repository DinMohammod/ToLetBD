import mongoose from 'mongoose';
import { PAYMENT_STATUS, SUBSCRIPTION_STATUS as SS } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Listing } from '../listings/listing.model.js';
import { Payment, Unlock } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';
import { UserSubscription, SubscriptionPlan } from './subscription.model.js';
import { ensureSubscriptionPlansSeeded } from './subscription.service.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);

/** Active, unexpired cycles right now. */
const activeFilter = () => ({
  status: SS.ACTIVE,
  expiresAt: mongoose.trusted({ $gt: new Date() }),
});

export async function adminListPlans() {
  await ensureSubscriptionPlansSeeded();
  const [plans, counts] = await Promise.all([
    SubscriptionPlan.find().sort({ order: 1 }).lean(),
    UserSubscription.aggregate([
      { $match: activeFilter() },
      { $group: { _id: '$planSlug', n: { $sum: 1 } } },
    ]),
  ]);
  const active = new Map(counts.map((c) => [c._id, c.n]));
  const adminIds = [...new Set(plans.flatMap((p) => p.history.map((h) => h.changedBy?.toString())))]
    .filter(Boolean)
    .map(oid);
  const admins = await User.find({ _id: inList(adminIds) })
    .select('name')
    .lean();
  const nameOf = (id) => admins.find((a) => a._id.equals(id))?.name ?? 'Admin';
  return plans.map((p) => ({
    slug: p.slug,
    name: p.name,
    priceBdt: p.priceBdt,
    creditBdt: p.creditBdt,
    bonusBdt: p.bonusBdt,
    validityDays: p.validityDays,
    support: p.support,
    prioritySupport: p.prioritySupport,
    isPopular: p.isPopular,
    isActive: p.isActive,
    version: p.version ?? 1,
    activeSubscribers: active.get(p.slug) ?? 0,
    history: [...p.history]
      .reverse()
      .slice(0, 10)
      .map((h) => ({
        version: h.version,
        priceBdt: h.priceBdt,
        creditBdt: h.creditBdt,
        isActive: h.isActive,
        note: h.note,
        by: nameOf(h.changedBy),
        at: h.changedAt,
      })),
  }));
}

/**
 * Changes a plan for future purchases. Cycles already bought keep the credit they were sold with.
 * Versioned (two admins can't overwrite each other), kept in the plan's history and audit-logged.
 */
export async function adminUpdatePlan(slug, body, req) {
  const { expectedVersion, note, ...fields } = body;
  const existing = await SubscriptionPlan.findOne({ slug }).lean();
  if (!existing) throw notFound('Plan not found');
  const unchanged = Object.entries(fields).every(([k, v]) => existing[k] === v);
  if (unchanged) throw badRequest('Nothing changed');
  if (!fields.isActive && existing.isActive) {
    const stillActive = await SubscriptionPlan.countDocuments({
      slug: mongoose.trusted({ $ne: slug }),
      isActive: true,
    });
    if (!stillActive) throw conflict('Keep at least one plan available');
  }

  const now = new Date();
  const version = expectedVersion + 1;
  const updated = await SubscriptionPlan.findOneAndUpdate(
    { slug, version: expectedVersion },
    {
      $set: { ...fields, bonusBdt: Math.max(0, fields.creditBdt - fields.priceBdt), version },
      $push: {
        history: {
          version,
          priceBdt: fields.priceBdt,
          creditBdt: fields.creditBdt,
          isActive: fields.isActive,
          note,
          changedBy: req.user._id,
          changedAt: now,
        },
      },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw conflict('This plan was changed in another window. Reload and try again.');
  // Only one plan carries the "Most Popular" badge.
  if (fields.isPopular) {
    await SubscriptionPlan.updateMany(
      { slug: mongoose.trusted({ $ne: slug }) },
      { $set: { isPopular: false } },
    );
  }
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.SUBSCRIPTION_PLAN_UPDATED,
    targetType: 'subscription_plan',
    targetId: slug,
    meta: {
      version,
      note,
      before: {
        priceBdt: existing.priceBdt,
        creditBdt: existing.creditBdt,
        isActive: existing.isActive,
      },
      after: { priceBdt: fields.priceBdt, creditBdt: fields.creditBdt, isActive: fields.isActive },
    },
  });
  return (await adminListPlans()).find((p) => p.slug === slug);
}

/** Numbers for the admin page: subscribers, credit in wallets, plan revenue, credit unlocks. */
export async function adminSubscriptionStats() {
  const [subs, revenue, creditUnlocks] = await Promise.all([
    UserSubscription.aggregate([
      { $match: activeFilter() },
      { $group: { _id: null, n: { $sum: 1 }, credit: { $sum: '$remainingCredit' } } },
    ]),
    Payment.aggregate([
      { $match: { kind: 'subscription', status: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, n: { $sum: 1 }, total: { $sum: '$amountBdt' } } },
    ]),
    Unlock.countDocuments({ source: 'credit' }),
  ]);
  return {
    activeSubscribers: subs[0]?.n ?? 0,
    creditInWallets: subs[0]?.credit ?? 0,
    planPayments: revenue[0]?.n ?? 0,
    planRevenueBdt: revenue[0]?.total ?? 0,
    creditUnlocks,
  };
}

/** One user's plan and credit unlocks, so an admin can pick the unlock to refund. */
export async function adminUserCredit(userId) {
  const _id = oid(userId);
  const user = _id && (await User.findById(_id).select('name phone email roles').lean());
  if (!user) throw notFound('User not found');
  const [active, unlocks] = await Promise.all([
    UserSubscription.findOne({ user: _id, ...activeFilter() }).lean(),
    Unlock.find({ user: _id, source: 'credit' }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  const listings = await Listing.find({ _id: inList(unlocks.map((u) => u.listing)) })
    .select('title')
    .lean();
  const titles = new Map(listings.map((l) => [l._id.toString(), l.title]));
  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      phone: user.phone ?? null,
      email: user.email ?? null,
      roles: user.roles,
    },
    subscription: active
      ? {
          planSlug: active.planSlug,
          remainingCredit: active.remainingCredit,
          totalCredit: active.totalCredit,
          expiresAt: active.expiresAt,
        }
      : null,
    creditUnlocks: unlocks.map((u) => ({
      listingId: u.listing.toString(),
      title: titles.get(u.listing.toString()) ?? 'Deleted listing',
      amountBdt: u.amountBdt,
      unlockedAt: u.createdAt,
      refundedAt: u.refundedAt ?? null,
    })),
  };
}
