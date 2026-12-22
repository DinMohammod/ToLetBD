import mongoose from 'mongoose';
import { FREE_OWNER_PLAN, PAYMENT_STATUS } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Payment } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';
import {
  OwnerSubscription,
  OwnerSubscriptionPlan,
  OwnerSubscriptionTransaction,
} from './ownerPlan.model.js';
import { enforceActiveLimit, ensureOwnerPlansSeeded, planView } from './ownerPlan.service.js';

const inList = (values) => mongoose.trusted({ $in: values });
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const liveNow = () => ({ status: 'active', expiresAt: mongoose.trusted({ $gt: new Date() }) });

async function usersByIds(ids) {
  const users = await User.find({ _id: inList(ids) })
    .select('name phone email')
    .lean();
  return new Map(users.map((u) => [u._id.toString(), u]));
}

const person = (u, id) =>
  id
    ? {
        id: id.toString(),
        name: u?.name ?? 'Deleted user',
        phone: u?.phone ?? null,
        email: u?.email ?? null,
      }
    : null;

export async function ownerPlansOverview() {
  await ensureOwnerPlansSeeded();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [owners, active, ended, byPlan, revenue, owners_total] = await Promise.all([
    OwnerSubscription.distinct('owner'),
    OwnerSubscription.countDocuments(liveNow()),
    OwnerSubscription.countDocuments({ status: inList(['expired', 'cancelled']) }),
    OwnerSubscription.aggregate([
      { $match: liveNow() },
      { $group: { _id: '$planSlug', n: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      {
        $match: {
          kind: inList(['owner_subscription', 'featured']),
          status: PAYMENT_STATUS.PAID,
          paidAt: mongoose.trusted({ $gte: since }),
        },
      },
      { $group: { _id: '$kind', total: { $sum: '$amountBdt' }, n: { $sum: 1 } } },
    ]),
    User.countDocuments({ roles: inList(['owner', 'agent']) }),
  ]);
  const plans = await OwnerSubscriptionPlan.find().sort({ order: 1 }).lean();
  const counts = new Map(byPlan.map((b) => [b._id, b.n]));
  const rev = Object.fromEntries(revenue.map((r) => [r._id, r]));
  return {
    totalSubscribers: owners.length,
    activeSubscriptions: active,
    expiredSubscriptions: ended,
    monthlyRevenueBdt: rev.owner_subscription?.total ?? 0,
    monthlyFeaturedRevenueBdt: rev.featured?.total ?? 0,
    planBreakdown: plans.map((p) => ({
      slug: p.slug,
      name: p.name,
      isActive: p.isActive,
      // Owners without a paid plan are on Free.
      subscribers:
        p.slug === FREE_OWNER_PLAN ? Math.max(0, owners_total - active) : (counts.get(p.slug) ?? 0),
    })),
  };
}

export async function listOwnerSubscriptions({ status, plan, q, page, limit }) {
  const filter = {};
  if (status) filter.status = status;
  if (plan) filter.planSlug = plan;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const digits = q.replace(/\D/g, '');
    const users = await User.find({
      $or: mongoose.trusted([
        { name: rx },
        { email: rx },
        ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits)) }] : []),
      ]),
    })
      .select('_id')
      .limit(500)
      .lean();
    filter.owner = inList(users.map((u) => u._id));
  }
  const [rows, total] = await Promise.all([
    OwnerSubscription.find(filter)
      .sort({ startedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    OwnerSubscription.countDocuments(filter),
  ]);
  const users = await usersByIds(rows.map((r) => r.owner));
  const now = new Date();
  return {
    items: rows.map((r) => ({
      id: r._id.toString(),
      owner: person(users.get(r.owner.toString()), r.owner),
      planSlug: r.planSlug,
      // An "active" cycle past its end is waiting for the job: show it as ending.
      status: r.status === 'active' && r.expiresAt <= now ? 'ending' : r.status,
      startedAt: r.startedAt,
      expiresAt: r.expiresAt,
      autoRenew: r.autoRenew,
      cancelledAt: r.cancelledAt ?? null,
      scheduledDowngrade: r.scheduledDowngradeSlug ?? null,
      endedAt: r.endedAt ?? null,
      endReason: r.endReason ?? null,
    })),
    total,
    page,
    limit,
  };
}

export async function listOwnerSubTransactions({ page = 1, limit = 30 } = {}) {
  const [rows, total] = await Promise.all([
    OwnerSubscriptionTransaction.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    OwnerSubscriptionTransaction.countDocuments(),
  ]);
  const users = await usersByIds(rows.flatMap((r) => [r.owner, r.by].filter(Boolean)));
  return {
    items: rows.map((r) => ({
      id: r._id.toString(),
      owner: person(users.get(r.owner.toString()), r.owner),
      type: r.type,
      planSlug: r.planSlug ?? null,
      amountBdt: r.amountBdt,
      status: r.status,
      note: r.note,
      by: r.by ? (users.get(r.by.toString())?.name ?? 'Admin') : null,
      createdAt: r.createdAt,
    })),
    total,
    page,
    limit,
  };
}

export async function adminListOwnerPlans() {
  await ensureOwnerPlansSeeded();
  const plans = await OwnerSubscriptionPlan.find().sort({ order: 1 }).lean();
  return plans.map((p) => ({
    ...planView(p),
    history: [...(p.history ?? [])]
      .reverse()
      .slice(0, 10)
      .map((h) => ({
        changes: h.changes,
        note: h.note,
        at: h.changedAt,
      })),
  }));
}

/** Price, limits and on/off. Free stays free and on. Applies to everyone on the plan straight away. */
export async function adminUpdateOwnerPlan(slug, { note, ...fields }, req) {
  const existing = await OwnerSubscriptionPlan.findOne({ slug }).lean();
  if (!existing) throw notFound('Plan not found');
  if (slug === FREE_OWNER_PLAN && (fields.priceBdt !== 0 || !fields.isActive)) {
    throw badRequest('The Free plan must stay free and available');
  }
  if (slug !== FREE_OWNER_PLAN && fields.priceBdt === 0) {
    throw badRequest('Only the Free plan can cost ৳0');
  }
  const changes = Object.fromEntries(
    Object.entries(fields)
      .filter(([k, v]) => existing[k] !== v)
      .map(([k, v]) => [k, { from: existing[k], to: v }]),
  );
  if (!Object.keys(changes).length) throw badRequest('Nothing changed');
  const updated = await OwnerSubscriptionPlan.findOneAndUpdate(
    { slug },
    {
      $set: fields,
      $push: { history: { changes, note, changedBy: req.user._id, changedAt: new Date() } },
    },
    { returnDocument: 'after' },
  ).lean();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.OWNER_PLAN_UPDATED,
    targetType: 'owner_plan',
    targetId: slug,
    meta: { changes, note },
  });
  return planView(updated);
}

/** Ends an owner's plan now: back to Free, excess listings unpublished (never deleted). */
export async function adminCancelOwnerSubscription(id, { reason } = {}, req) {
  const _id = oid(id);
  const sub = _id && (await OwnerSubscription.findById(_id).lean());
  if (!sub) throw notFound('Subscription not found');
  if (sub.status !== 'active') throw conflict('This subscription is not active');
  const now = new Date();
  await OwnerSubscription.updateOne(
    { _id, status: 'active' },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: now,
        endedAt: now,
        autoRenew: false,
        endReason: `cancelled by admin${reason ? `: ${reason}` : ''}`,
      },
    },
  );
  const free = await OwnerSubscriptionPlan.findOne({ slug: FREE_OWNER_PLAN }).lean();
  const unpublished = await enforceActiveLimit(sub.owner, free.activeListingLimit);
  await OwnerSubscriptionTransaction.create({
    owner: sub.owner,
    plan: sub.plan,
    planSlug: sub.planSlug,
    subscription: sub._id,
    type: 'cancellation',
    note: `Cancelled by admin${reason ? `: ${reason}` : ''}. ${unpublished} listing(s) unpublished.`,
    by: req.user._id,
  });
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.OWNER_PLAN_CHANGED,
    targetType: 'user',
    targetId: sub.owner,
    meta: { action: 'admin_cancelled', plan: sub.planSlug, reason: reason ?? null, unpublished },
  });
  return { cancelled: true, unpublished };
}
