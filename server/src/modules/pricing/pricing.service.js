import mongoose from 'mongoose';
import { CURRENCY, DEFAULT_CATALOG, DEFAULT_UNLOCK_PRICES } from '@pp/shared';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { Category, Subcategory } from '../catalog/catalog.model.js';
import { UnlockPrice } from './pricing.model.js';

const inList = (values) => mongoose.trusted({ $in: values });

const CACHE_MS = 60_000;
let cache = null;

export function invalidatePricingCache() {
  cache = null;
}

/** Inserts default unlock fees for any missing subcategories. Never overwrites admin edits. */
export async function ensurePricingSeeded() {
  const now = new Date();
  const ops = [];
  for (const cat of DEFAULT_CATALOG) {
    for (const sub of cat.subcategories) {
      const amountBdt = DEFAULT_UNLOCK_PRICES[sub.key] ?? 50;
      ops.push({
        updateOne: {
          filter: { subcategoryKey: sub.key },
          update: {
            $setOnInsert: {
              subcategoryKey: sub.key,
              categoryKey: cat.key,
              amountBdt,
              currency: CURRENCY,
              version: 1,
              lastNote: 'Initial default price',
              history: [
                {
                  version: 1,
                  amountBdt,
                  note: 'Initial default price',
                  changedAt: now,
                },
              ],
            },
          },
          upsert: true,
        },
      });
    }
  }
  const res = await UnlockPrice.bulkWrite(ops, { ordered: false });
  if (res.upsertedCount) {
    logger.info({ added: res.upsertedCount }, 'Pricing: added default unlock fees');
  }
  invalidatePricingCache();
  return res.upsertedCount;
}

async function allPrices() {
  if (cache && cache.at > Date.now() - CACHE_MS) return cache.map;
  const rows = await UnlockPrice.find().lean();
  cache = { at: Date.now(), map: new Map(rows.map((r) => [r.subcategoryKey, r])) };
  return cache.map;
}

/** Returns { amountBdt, currency, version } for one subcategory. Falls back to default constant if unseeded. */
export async function getUnlockPrice(subcategoryKey) {
  const map = await allPrices();
  const doc = map.get(subcategoryKey);
  if (doc) {
    return { amountBdt: doc.amountBdt, currency: doc.currency || CURRENCY, version: doc.version };
  }
  return {
    amountBdt: DEFAULT_UNLOCK_PRICES[subcategoryKey] ?? 50,
    currency: CURRENCY,
    version: 1,
  };
}

/** Public list: unlock fees for active subcategories in active categories. */
export async function listPublicPrices() {
  const cats = await Category.find({ active: true }).select('key').lean();
  const subs = await Subcategory.find({
    active: true,
    categoryKey: inList(cats.map((c) => c.key)),
  })
    .select('key categoryKey order')
    .sort({ order: 1 })
    .lean();
  const map = await allPrices();
  return subs.map((s) => {
    const doc = map.get(s.key);
    return {
      subcategoryKey: s.key,
      categoryKey: s.categoryKey,
      amountBdt: doc ? doc.amountBdt : (DEFAULT_UNLOCK_PRICES[s.key] ?? 50),
      currency: doc?.currency || CURRENCY,
      version: doc?.version ?? 1,
    };
  });
}

/** Admin list: all unlock fees enriched with category and subcategory names. */
export async function listAdminPrices() {
  const [cats, subs, prices] = await Promise.all([
    Category.find().sort({ order: 1 }).lean(),
    Subcategory.find().sort({ order: 1 }).lean(),
    UnlockPrice.find().lean(),
  ]);
  const catMap = new Map(cats.map((c) => [c.key, c]));
  const priceMap = new Map(prices.map((p) => [p.subcategoryKey, p]));
  const orderedSubs = [...subs].sort((a, b) => {
    const ca = catMap.get(a.categoryKey)?.order ?? 0;
    const cb = catMap.get(b.categoryKey)?.order ?? 0;
    return ca - cb || a.order - b.order;
  });

  return orderedSubs.map((s) => {
    const cat = catMap.get(s.categoryKey);
    const p = priceMap.get(s.key);
    return {
      subcategoryKey: s.key,
      subcategoryName: s.name,
      categoryKey: s.categoryKey,
      categoryName: cat?.name ?? { en: s.categoryKey, bn: '' },
      active: Boolean(s.active && cat?.active),
      amountBdt: p ? p.amountBdt : (DEFAULT_UNLOCK_PRICES[s.key] ?? 50),
      currency: p?.currency || CURRENCY,
      version: p?.version ?? 1,
      lastNote: p?.lastNote ?? 'Initial default price',
      updatedAt: p?.updatedAt ?? null,
    };
  });
}

export async function getPriceHistory(subcategoryKey) {
  const doc = await UnlockPrice.findOne({ subcategoryKey })
    .populate('history.changedBy', 'name')
    .lean();
  if (!doc) throw notFound('Pricing record not found');
  return {
    subcategoryKey: doc.subcategoryKey,
    amountBdt: doc.amountBdt,
    currency: doc.currency || CURRENCY,
    version: doc.version,
    history: [...doc.history]
      .sort((a, b) => b.version - a.version)
      .map((h) => ({
        version: h.version,
        amountBdt: h.amountBdt,
        note: h.note,
        changedBy: h.changedBy?.name ?? 'System',
        changedAt: h.changedAt,
      })),
  };
}

export async function updatePrice(subcategoryKey, { amountBdt, expectedVersion, note }, req) {
  const existing = await UnlockPrice.findOne({ subcategoryKey }).lean();
  if (!existing) throw notFound('Pricing record not found');
  if (existing.amountBdt === amountBdt) {
    throw badRequest('The price is already set to that amount');
  }
  const now = new Date();
  const nextVersion = expectedVersion + 1;
  const updated = await UnlockPrice.findOneAndUpdate(
    { subcategoryKey, version: expectedVersion },
    {
      $set: {
        amountBdt,
        version: nextVersion,
        lastNote: note,
        updatedBy: req.user._id,
      },
      $push: {
        history: {
          version: nextVersion,
          amountBdt,
          note,
          changedBy: req.user._id,
          changedAt: now,
        },
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) {
    throw conflict('This price was changed in another window. Reload and try again.');
  }
  invalidatePricingCache();
  await audit(req, {
    actorId: req.user._id,
    action: AUDIT_ACTIONS.PRICING_UPDATED,
    targetType: 'pricing',
    targetId: subcategoryKey,
    meta: { before: existing.amountBdt, after: amountBdt, version: nextVersion, note },
  });
  return {
    subcategoryKey: updated.subcategoryKey,
    categoryKey: updated.categoryKey,
    amountBdt: updated.amountBdt,
    currency: updated.currency || CURRENCY,
    version: updated.version,
    lastNote: updated.lastNote,
    updatedAt: updated.updatedAt,
  };
}
