import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AVAILABILITY, LISTING_STATUS, PAYMENT_STATUS, ROLES } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { SEEKER_ONLY_MESSAGES, isSeekerAccount, seekerOnly } from '../../lib/roles.js';
import { decryptField } from '../../lib/fieldCrypto.js';
import { getPaymentProvider, sslcommerzProvider } from '../../providers/payment/index.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { Listing, ListingPrivate } from '../listings/listing.model.js';
import { describeLocation } from '../locations/location.service.js';
import { schedulePostUnlockCheck } from '../notifications/notification.service.js';
import { activateSubscriptionFromPayment } from '../subscriptions/subscription.service.js';
import { activatePackFromPayment } from '../categoryPacks/categoryPack.service.js';
import {
  activateFeaturedFromPayment,
  activateOwnerPlanFromPayment,
} from '../ownerPlans/ownerPlan.service.js';
import { getUnlockPrice } from '../pricing/pricing.service.js';
import { Payment, Unlock } from './payment.model.js';

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);
const inList = (values) => mongoose.trusted({ $in: values });

export const buildGoogleMapsUrl = (geo) =>
  `https://www.google.com/maps/search/?api=1&query=${geo.lat},${geo.lng}`;

export function decryptPrivateForUnlock(p) {
  if (!p) return null;
  const geo = JSON.parse(decryptField(p.geo));
  return {
    phones: p.phones.map((ph) => ({ number: decryptField(ph.number), whatsapp: ph.whatsapp })),
    address: decryptField(p.address),
    geo,
    googleMapsUrl: buildGoogleMapsUrl(geo),
    // Whether there is a nameplate photo; the photo itself comes from GET /listings/:id/nameplate.
    hasNameplate: Boolean(p.nameplateKey),
  };
}

async function isSubcategoryVisible(subcategoryKey, categoryKey) {
  const [cat, sub] = await Promise.all([
    Category.findOne({ key: categoryKey, active: true }).select('_id').lean(),
    Subcategory.findOne({ key: subcategoryKey, active: true }).select('_id').lean(),
  ]);
  return Boolean(cat && sub);
}

const generateTranId = () =>
  `TL${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

/**
 * The listing a user wants to unlock, if they may: live, visible, not their own.
 * Returns { listing, existingUnlock }. A rented listing is refused unless already unlocked.
 */
export async function loadUnlockableListing(user, listingId) {
  // Also checked on the routes; here so every unlock path (pack, credit, free, paid) refuses
  // owner, agent and admin accounts.
  if (!isSeekerAccount(user)) throw seekerOnly(SEEKER_ONLY_MESSAGES.unlock);
  const _id = oid(listingId);
  const listing = _id && (await Listing.findOne({ _id, status: LISTING_STATUS.PUBLISHED }).lean());
  if (!listing || !(await isSubcategoryVisible(listing.subcategoryKey, listing.categoryKey))) {
    throw notFound('Listing not found');
  }
  if (listing.owner.equals(user._id)) {
    throw badRequest('You already own this listing');
  }
  const existingUnlock = await Unlock.findOne({ user: user._id, listing: listing._id }).lean();
  // Nobody pays for a property the owner has already marked rented.
  if (!existingUnlock && listing.availability === AVAILABILITY.RENTED) {
    throw conflict('This property has already been rented, so it cannot be unlocked.');
  }
  return { listing, existingUnlock };
}

export async function startUnlockPayment(user, listingId, req) {
  const { listing, existingUnlock } = await loadUnlockableListing(user, listingId);
  if (existingUnlock) {
    return { alreadyUnlocked: true, listingId: listing._id.toString() };
  }

  const price = await getUnlockPrice(listing.subcategoryKey);
  const tranId = generateTranId();

  // Free unlock: grant immediately in a transaction without redirecting to a payment gateway.
  if (price.amountBdt === 0) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const [payment] = await Payment.create(
          [
            {
              tranId,
              user: user._id,
              listing: listing._id,
              subcategoryKey: listing.subcategoryKey,
              amountBdt: 0,
              currency: price.currency,
              pricingVersion: price.version,
              provider: 'free',
              status: PAYMENT_STATUS.PAID,
              paidAt: new Date(),
            },
          ],
          { session },
        );
        await Unlock.updateOne(
          { user: user._id, listing: listing._id },
          {
            $setOnInsert: {
              user: user._id,
              listing: listing._id,
              payment: payment._id,
              amountBdt: 0,
              source: 'free',
              pricingVersion: price.version,
            },
          },
          { upsert: true, session },
        );
      });
    } finally {
      await session.endSession();
    }
    const unlockDoc = await Unlock.findOne({ user: user._id, listing: listing._id }).lean();
    if (unlockDoc) {
      await schedulePostUnlockCheck({
        ownerId: listing.owner,
        listingId: listing._id,
        unlockId: unlockDoc._id,
      }).catch(() => {});
    }
    await audit(req, {
      actorId: user._id,
      action: AUDIT_ACTIONS.LISTING_UNLOCKED,
      targetType: 'listing',
      targetId: listing._id,
      meta: { amountBdt: 0, provider: 'free' },
    });
    return { unlocked: true, listingId: listing._id.toString() };
  }

  const env = getEnv();
  const providerSession = await getPaymentProvider().initSession({
    tranId,
    amountBdt: price.amountBdt,
    listingTitle: listing.title,
    user,
  });

  const payment = await Payment.create({
    tranId,
    user: user._id,
    listing: listing._id,
    subcategoryKey: listing.subcategoryKey,
    amountBdt: price.amountBdt,
    currency: price.currency,
    pricingVersion: price.version,
    provider: env.PAYMENT_PROVIDER,
    status: PAYMENT_STATUS.PENDING,
    providerSessionKey: providerSession.providerSessionKey,
  });

  await audit(req, {
    actorId: user._id,
    action: AUDIT_ACTIONS.PAYMENT_INITIATED,
    targetType: 'payment',
    targetId: payment._id,
    meta: {
      listingId: listing._id.toString(),
      amountBdt: price.amountBdt,
      provider: env.PAYMENT_PROVIDER,
    },
  });

  return {
    payment: {
      tranId: payment.tranId,
      amountBdt: payment.amountBdt,
      currency: payment.currency,
      status: payment.status,
      provider: payment.provider,
    },
    gatewayUrl: providerSession.gatewayUrl,
  };
}

/**
 * Atomically transitions a payment and grants the permanent Unlock on success.
 * gatewayConfirmed: the success was checked with the gateway's validation API. Only then may a payment
 * already marked failed/cancelled become paid: the fail/cancel callbacks carry no proof, so an
 * unverified (or forged) cancel must not cost a customer whose money the gateway did take.
 * Success is reported and audited only after the payment really is paid and the Unlock exists.
 */
export async function finalizePayment(
  { tranId, outcome, valId, failureReason, gatewayConfirmed = false },
  req,
) {
  const payment = await Payment.findOne({ tranId });
  if (!payment) throw notFound('Payment not found');
  const result = (status) => ({
    status,
    kind: payment.kind ?? 'unlock',
    listingId: payment.listing ? payment.listing.toString() : null,
  });
  if (payment.status === PAYMENT_STATUS.PAID) return result(PAYMENT_STATUS.PAID);

  if (outcome === 'success') {
    const now = new Date();
    let transitioned = false;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        transitioned = false; // withTransaction may run this again after a transient error
        const fromStatuses = gatewayConfirmed
          ? [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED, PAYMENT_STATUS.CANCELLED]
          : [PAYMENT_STATUS.PENDING];
        const updated = await Payment.findOneAndUpdate(
          { _id: payment._id, status: inList(fromStatuses) },
          {
            $set: {
              status: PAYMENT_STATUS.PAID,
              paidAt: now,
              ...(valId ? { providerValId: valId } : {}),
            },
            $unset: { failureReason: 1 },
          },
          { returnDocument: 'after', session },
        );
        if (!updated) return;
        transitioned = true;
        if (payment.kind === 'subscription') {
          // A plan: start (or renew into) a 30-day credit cycle, in this same transaction.
          await activateSubscriptionFromPayment(updated, session, now);
          return;
        }
        if (payment.kind === 'owner_subscription') {
          await activateOwnerPlanFromPayment(updated, session, now);
          return;
        }
        if (payment.kind === 'featured') {
          await activateFeaturedFromPayment(updated, session, now);
          return;
        }
        if (payment.kind === 'category_pack') {
          await activatePackFromPayment(updated, session, now);
          return;
        }
        await Unlock.updateOne(
          { user: payment.user, listing: payment.listing },
          {
            $setOnInsert: {
              user: payment.user,
              listing: payment.listing,
              payment: payment._id,
              amountBdt: payment.amountBdt,
              source: 'single',
              pricingVersion: payment.pricingVersion,
            },
          },
          { upsert: true, session },
        );
      });
    } finally {
      await session.endSession();
    }
    if (payment.kind !== 'unlock' && payment.kind) {
      const current = await Payment.findById(payment._id).select('status').lean();
      if (!transitioned || current?.status !== PAYMENT_STATUS.PAID) {
        return result(current?.status ?? payment.status);
      }
      await audit(req, {
        actorId: payment.user,
        action: AUDIT_ACTIONS.SUBSCRIPTION_ACTIVATED,
        targetType: 'payment',
        targetId: payment._id,
        meta: {
          kind: payment.kind,
          plan: payment.planSlug ?? payment.ownerPlanSlug ?? payment.featuredPlanSlug,
          ...(payment.ownerSubAction ? { action: payment.ownerSubAction } : {}),
          amountBdt: payment.amountBdt,
          autoRenewal: Boolean(payment.autoRenewal),
        },
      });
      return result(PAYMENT_STATUS.PAID);
    }
    const [current, unlockDoc, listingDoc] = await Promise.all([
      Payment.findById(payment._id).select('status').lean(),
      Unlock.findOne({ user: payment.user, listing: payment.listing }).lean(),
      Listing.findById(payment.listing).select('owner').lean(),
    ]);
    // Report the real status. Only the call that made the change audits it, so a duplicate
    // callback racing this one, or a mock success on an already failed payment, logs nothing.
    if (!transitioned || current?.status !== PAYMENT_STATUS.PAID || !unlockDoc) {
      return result(current?.status ?? payment.status);
    }
    if (listingDoc) {
      await schedulePostUnlockCheck({
        ownerId: listingDoc.owner,
        listingId: payment.listing,
        unlockId: unlockDoc._id,
      }).catch(() => {});
    }
    await audit(req, {
      actorId: payment.user,
      action: AUDIT_ACTIONS.PAYMENT_SUCCEEDED,
      targetType: 'payment',
      targetId: payment._id,
      meta: { listingId: payment.listing.toString(), amountBdt: payment.amountBdt },
    });
    await audit(req, {
      actorId: payment.user,
      action: AUDIT_ACTIONS.LISTING_UNLOCKED,
      targetType: 'listing',
      targetId: payment.listing,
      meta: { amountBdt: payment.amountBdt, provider: payment.provider },
    });
    return result(PAYMENT_STATUS.PAID);
  }

  const nextStatus = outcome === 'cancelled' ? PAYMENT_STATUS.CANCELLED : PAYMENT_STATUS.FAILED;
  await Payment.updateOne(
    { _id: payment._id, status: PAYMENT_STATUS.PENDING },
    { $set: { status: nextStatus, ...(failureReason ? { failureReason } : {}) } },
  );
  await audit(req, {
    actorId: payment.user,
    action: AUDIT_ACTIONS.PAYMENT_FAILED,
    targetType: 'payment',
    targetId: payment._id,
    meta: {
      ...(payment.listing ? { listingId: payment.listing.toString() } : {}),
      kind: payment.kind ?? 'unlock',
      status: nextStatus,
    },
  });
  return result(nextStatus);
}

export async function getMockPayment(user, tranId) {
  if (getEnv().PAYMENT_PROVIDER !== 'mock') throw notFound('Not found');
  const payment = await Payment.findOne({ tranId, user: user._id }).lean();
  if (!payment) throw notFound('Payment not found');
  if (payment.kind === 'category_pack') {
    return {
      tranId: payment.tranId,
      kind: payment.kind,
      amountBdt: payment.amountBdt,
      currency: payment.currency,
      status: payment.status,
      listingId: null,
      listingTitle: `Category pack: ${payment.packSlug.replace(/_/g, ' ')}`,
      location: [],
    };
  }
  if (payment.kind === 'owner_subscription' || payment.kind === 'featured') {
    const listing = payment.listing
      ? await Listing.findById(payment.listing).select('title').lean()
      : null;
    return {
      tranId: payment.tranId,
      kind: payment.kind,
      amountBdt: payment.amountBdt,
      currency: payment.currency,
      status: payment.status,
      listingId: payment.listing ? payment.listing.toString() : null,
      listingTitle:
        payment.kind === 'featured'
          ? `Featured listing (${payment.featuredPlanSlug}): ${listing?.title ?? 'Listing'}`
          : `Owner plan: ${payment.ownerPlanSlug} (${payment.ownerSubAction})`,
      location: [],
    };
  }
  if (payment.kind === 'subscription') {
    return {
      tranId: payment.tranId,
      kind: 'subscription',
      amountBdt: payment.amountBdt,
      currency: payment.currency,
      status: payment.status,
      planSlug: payment.planSlug,
      listingId: null,
      listingTitle: `${payment.planSlug[0].toUpperCase()}${payment.planSlug.slice(1)} plan (30 days)`,
      location: [],
    };
  }
  const listing = await Listing.findById(payment.listing).select('title location').lean();
  return {
    tranId: payment.tranId,
    kind: 'unlock',
    amountBdt: payment.amountBdt,
    currency: payment.currency,
    status: payment.status,
    listingId: payment.listing.toString(),
    listingTitle: listing?.title ?? 'Property listing',
    location: listing ? await describeLocation(listing.location?.key) : [],
  };
}

/** Payment kinds a seeker buys; the rest (owner plans, featured boosts) are for owners and agents. */
const SEEKER_PAYMENT_KINDS = new Set(['unlock', 'subscription', 'category_pack']);

/**
 * The account confirming a payment must still be allowed to buy what it is for. Payments are only
 * created for the right account type, so this matters for a payment started before the account
 * type rules existed. Gateway callbacks are not checked here: by then the money has been taken.
 */
function assertMayComplete(user, payment) {
  const kind = payment.kind ?? 'unlock';
  if (SEEKER_PAYMENT_KINDS.has(kind)) {
    if (!isSeekerAccount(user)) {
      throw seekerOnly(
        kind === 'unlock' ? SEEKER_ONLY_MESSAGES.unlock : SEEKER_ONLY_MESSAGES.packs,
      );
    }
  } else if (!user.roles.includes(ROLES.OWNER) && !user.roles.includes(ROLES.AGENT)) {
    throw forbidden('Only property owner accounts can buy owner plans and featured boosts.');
  }
}

export async function completeMockPayment(user, tranId, { outcome }, req) {
  if (getEnv().PAYMENT_PROVIDER !== 'mock') throw notFound('Not found');
  const payment = await Payment.findOne({ tranId, user: user._id }).lean();
  if (!payment) throw notFound('Payment not found');
  if (outcome === 'success') assertMayComplete(user, payment);
  return finalizePayment(
    {
      tranId,
      outcome,
      failureReason:
        outcome === 'failed'
          ? 'Simulated failure'
          : outcome === 'cancelled'
            ? 'Cancelled by user'
            : undefined,
    },
    req,
  );
}

export async function handleSslcommerzCallback(kind, payload, req) {
  const tranId = payload?.tran_id;
  if (!tranId) throw badRequest('Missing tran_id');
  const payment = await Payment.findOne({ tranId }).lean();
  if (!payment) throw notFound('Payment not found');

  if (kind === 'success' || kind === 'ipn') {
    const valId = payload?.val_id;
    const valid =
      valId &&
      (await sslcommerzProvider.validatePayment({
        valId,
        expectedAmountBdt: payment.amountBdt,
        expectedTranId: payment.tranId,
      }));
    if (!valid) {
      return finalizePayment(
        { tranId, outcome: 'failed', failureReason: 'Gateway validation failed' },
        req,
      );
    }
    return finalizePayment({ tranId, outcome: 'success', valId, gatewayConfirmed: true }, req);
  }
  if (kind === 'cancel') {
    return finalizePayment({ tranId, outcome: 'cancelled', failureReason: 'Cancelled' }, req);
  }
  return finalizePayment(
    { tranId, outcome: 'failed', failureReason: payload?.error || 'Failed' },
    req,
  );
}

export async function listMyUnlocks(user) {
  const unlocks = await Unlock.find({ user: user._id }).sort({ createdAt: -1 }).limit(100).lean();
  if (!unlocks.length) return [];
  const listingIds = unlocks.map((u) => u.listing);
  const [listings, privates] = await Promise.all([
    Listing.find({ _id: inList(listingIds) }).lean(),
    ListingPrivate.find({ listing: inList(listingIds) }).lean(),
  ]);
  const subs = await Subcategory.find({
    key: inList([...new Set(listings.map((l) => l.subcategoryKey))]),
  }).lean();
  const listingMap = new Map(listings.map((l) => [l._id.toString(), l]));
  const privateMap = new Map(privates.map((p) => [p.listing.toString(), p]));
  const subMap = new Map(subs.map((s) => [s.key, s]));

  return Promise.all(
    unlocks.map(async (u) => {
      const l = listingMap.get(u.listing.toString());
      const sub = l ? subMap.get(l.subcategoryKey) : null;
      return {
        id: u._id.toString(),
        listingId: u.listing.toString(),
        amountBdt: u.amountBdt,
        source: u.source ?? 'single',
        unlockedAt: u.createdAt,
        title: l?.title ?? 'Property listing',
        rent: l?.rent ?? null,
        availability: l?.availability ?? null,
        subcategory: sub ? { key: sub.key, name: sub.name } : null,
        location: l ? await describeLocation(l.location?.key) : [],
        cover: l?.photos?.[0] ? { url: l.photos[0].url, thumbUrl: l.photos[0].thumbUrl } : null,
        private: decryptPrivateForUnlock(privateMap.get(u.listing.toString())),
      };
    }),
  );
}

export async function listMyPayments(user) {
  const rows = await Payment.find({ user: user._id }).sort({ createdAt: -1 }).limit(50).lean();
  return rows.map((p) => ({
    id: p._id.toString(),
    tranId: p.tranId,
    kind: p.kind ?? 'unlock',
    listingId: p.listing ? p.listing.toString() : null,
    planSlug: p.planSlug ?? null,
    amountBdt: p.amountBdt,
    currency: p.currency,
    provider: p.provider,
    status: p.status,
    paidAt: p.paidAt ?? null,
    createdAt: p.createdAt,
  }));
}
