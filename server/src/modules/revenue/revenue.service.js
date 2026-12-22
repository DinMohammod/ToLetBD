import mongoose from 'mongoose';
import {
  PAYMENT_STATUS,
  REVENUE_SOURCES,
  REVENUE_SOURCE_KINDS,
  REVENUE_SOURCE_LABELS,
} from '@pp/shared';
import { badRequest } from '../../lib/errors.js';
import { Listing } from '../listings/listing.model.js';
import { Payment } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';

const inList = (values) => mongoose.trusted({ $in: values });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- time ranges (Bangladesh time)

/** Bangladesh is UTC+6 all year (no daylight saving), so days and months are cut at local midnight. */
const TZ = '+06:00';
const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const local = (date) => {
  const d = new Date(date.getTime() + OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
};
const localMidnight = (y, m, d) => new Date(Date.UTC(y, m, d) - OFFSET_MS);
const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return localMidnight(y, m - 1, d);
};

/**
 * The window a report covers: [start, end). Without dates: the last 30 days (daily), the last 12
 * months (monthly) or the last 5 years (yearly), each ending with the current day/month/year.
 * The previous window is the same length right before it, for the "vs previous" comparison.
 */
export function resolveRange(granularity, { from, to } = {}, now = new Date()) {
  let start;
  let end;
  if (from || to) {
    if (!from || !to) throw badRequest('Give both from and to dates');
    start = parseDay(from);
    end = new Date(parseDay(to).getTime() + DAY_MS);
    if (end <= start) throw badRequest('The end date must be on or after the start date');
    if (end - start > 10 * 366 * DAY_MS) throw badRequest('Pick a range of 10 years or less');
  } else {
    const t = local(now);
    if (granularity === 'daily') {
      end = localMidnight(t.y, t.m, t.d + 1);
      start = localMidnight(t.y, t.m, t.d - 29);
    } else if (granularity === 'yearly') {
      end = localMidnight(t.y + 1, 0, 1);
      start = localMidnight(t.y - 4, 0, 1);
    } else {
      end = localMidnight(t.y, t.m + 1, 1);
      start = localMidnight(t.y, t.m - 11, 1);
    }
  }
  const length = end - start;
  return { start, end, previous: { start: new Date(start - length), end: start } };
}

const KEY_FORMAT = { daily: '%Y-%m-%d', monthly: '%Y-%m', yearly: '%Y' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

/** Every bucket in the range, so days or months without income still show as ৳0. */
function bucketsFor(granularity, start, end) {
  const out = [];
  const s = local(start);
  let i = 0;
  for (;;) {
    let at;
    if (granularity === 'daily') at = localMidnight(s.y, s.m, s.d + i);
    else if (granularity === 'monthly') at = localMidnight(s.y, s.m + i, 1);
    else at = localMidnight(s.y + i, 0, 1);
    if (at >= end || out.length > 4000) break;
    const p = local(at);
    if (granularity === 'daily') {
      out.push({ key: `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`, label: `${p.d} ${MONTHS[p.m]}` });
    } else if (granularity === 'monthly') {
      out.push({ key: `${p.y}-${pad(p.m + 1)}`, label: `${MONTHS[p.m]} ${p.y}` });
    } else {
      out.push({ key: `${p.y}`, label: `${p.y}` });
    }
    i += 1;
  }
  return out;
}

// ---------------------------------------------------------------- shared pieces

const KIND_TO_SOURCE = Object.fromEntries(
  Object.entries(REVENUE_SOURCE_KINDS).flatMap(([source, kinds]) => kinds.map((k) => [k, source])),
);
const USER_SOURCES = ['user_unlock', 'user_subscription'];
const OWNER_SOURCES = ['owner_subscription', 'featured_addon'];
const kindsOf = (sources) => sources.flatMap((s) => REVENUE_SOURCE_KINDS[s]);
const BOOKED = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED];

/** Money actually received: paid (or later refunded), above ৳0, paid inside the window. */
const revenueMatch = (start, end, kinds = kindsOf(REVENUE_SOURCES)) => ({
  status: inList(BOOKED),
  kind: inList(kinds),
  amountBdt: mongoose.trusted({ $gt: 0 }),
  paidAt: mongoose.trusted({ $gte: start, $lt: end }),
});

async function totalsFor(start, end) {
  const rows = await Payment.aggregate([
    { $match: revenueMatch(start, end) },
    {
      $group: {
        _id: { kind: '$kind', status: '$status' },
        amount: { $sum: '$amountBdt' },
        count: { $sum: 1 },
      },
    },
  ]);
  const bySource = Object.fromEntries(REVENUE_SOURCES.map((s) => [s, 0]));
  let refunds = 0;
  let count = 0;
  for (const r of rows) {
    bySource[KIND_TO_SOURCE[r._id.kind]] += r.amount;
    if (r._id.status === PAYMENT_STATUS.REFUNDED) refunds += r.amount;
    count += r.count;
  }
  const gross = REVENUE_SOURCES.reduce((n, s) => n + bySource[s], 0);
  return {
    totalRevenue: gross,
    refunds,
    netRevenue: gross - refunds,
    userRevenue: USER_SOURCES.reduce((n, s) => n + bySource[s], 0),
    ownerRevenue: OWNER_SOURCES.reduce((n, s) => n + bySource[s], 0),
    transactions: count,
    bySource,
  };
}

const change = (now, before) =>
  before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : now > 0 ? null : 0;

// ---------------------------------------------------------------- endpoints

export async function revenueSummary({ period, from, to }) {
  const range = resolveRange(period, { from, to });
  const [current, previous] = await Promise.all([
    totalsFor(range.start, range.end),
    totalsFor(range.previous.start, range.previous.end),
  ]);
  return {
    range: { from: range.start, to: range.end },
    previousRange: { from: range.previous.start, to: range.previous.end },
    ...current,
    // % change vs the previous window of the same length; null when there was nothing before.
    change: {
      totalRevenue: change(current.totalRevenue, previous.totalRevenue),
      netRevenue: change(current.netRevenue, previous.netRevenue),
      userRevenue: change(current.userRevenue, previous.userRevenue),
      ownerRevenue: change(current.ownerRevenue, previous.ownerRevenue),
      transactions: change(current.transactions, previous.transactions),
    },
    previous: {
      totalRevenue: previous.totalRevenue,
      netRevenue: previous.netRevenue,
      transactions: previous.transactions,
    },
  };
}

const BUCKET_FIELD = {
  user_unlock: 'userSingleUnlock',
  user_subscription: 'userSubscription',
  owner_subscription: 'ownerSubscription',
  featured_addon: 'featuredAddon',
};

export async function revenueChart({ granularity, source, from, to }) {
  const range = resolveRange(granularity, { from, to });
  const sources = source === 'all' ? REVENUE_SOURCES : [source];
  const rows = await Payment.aggregate([
    { $match: revenueMatch(range.start, range.end, kindsOf(sources)) },
    {
      $group: {
        _id: {
          key: {
            $dateToString: { format: KEY_FORMAT[granularity], date: '$paidAt', timezone: TZ },
          },
          kind: '$kind',
        },
        amount: { $sum: '$amountBdt' },
      },
    },
  ]);
  const byKey = new Map();
  for (const r of rows) {
    const field = BUCKET_FIELD[KIND_TO_SOURCE[r._id.kind]];
    const b = byKey.get(r._id.key) ?? {};
    b[field] = (b[field] ?? 0) + r.amount;
    byKey.set(r._id.key, b);
  }
  return {
    granularity,
    source,
    range: { from: range.start, to: range.end },
    buckets: bucketsFor(granularity, range.start, range.end).map(({ key, label }) => {
      const b = byKey.get(key) ?? {};
      const values = Object.fromEntries(Object.values(BUCKET_FIELD).map((f) => [f, b[f] ?? 0]));
      return { key, label, total: Object.values(values).reduce((n, v) => n + v, 0), ...values };
    }),
  };
}

// ---------------------------------------------------------------- ledger

async function ledgerFilter({ source, role, status, search, from, to }) {
  let sources = source === 'all' ? REVENUE_SOURCES : [source];
  if (role === 'user') sources = sources.filter((s) => USER_SOURCES.includes(s));
  if (role === 'owner') sources = sources.filter((s) => OWNER_SOURCES.includes(s));
  const filter = {
    kind: inList(kindsOf(sources)),
    status: status === 'all' ? inList(BOOKED) : status,
    amountBdt: mongoose.trusted({ $gt: 0 }),
  };
  if (from || to) {
    const r = resolveRange('daily', { from, to });
    filter.paidAt = mongoose.trusted({ $gte: r.start, $lt: r.end });
  }
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const digits = search.replace(/\D/g, '');
    const payers = await User.find({
      $or: mongoose.trusted([
        { name: rx },
        { email: rx },
        ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits)) }] : []),
      ]),
    })
      .select('_id')
      .limit(1000)
      .lean();
    filter.$or = mongoose.trusted([
      { tranId: rx },
      ...(payers.length ? [{ user: inList(payers.map((p) => p._id)) }] : []),
    ]);
  }
  return filter;
}

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');

/** What was bought, in words: the plan, pack or listing. */
function itemOf(p, titles) {
  const title = p.listing ? (titles.get(p.listing.toString()) ?? 'Deleted listing') : null;
  switch (p.kind) {
    case 'unlock':
      return title;
    case 'category_pack':
      return `${capital(p.packSlug)} pack`;
    case 'subscription':
      return `${capital(p.planSlug)} credit plan`;
    case 'owner_subscription':
      return `${capital(p.ownerPlanSlug)} plan (${p.ownerSubAction ?? 'subscribe'}${p.autoRenewal ? ', auto' : ''})`;
    case 'featured':
      return `${capital(p.featuredPlanSlug)} boost · ${title}`;
    default:
      return '';
  }
}

async function ledgerRows(rows) {
  const [users, listings] = await Promise.all([
    User.find({ _id: inList([...new Set(rows.map((r) => r.user.toString()))]) })
      .select('name phone email')
      .lean(),
    Listing.find({ _id: inList(rows.filter((r) => r.listing).map((r) => r.listing)) })
      .select('title')
      .lean(),
  ]);
  const byUser = new Map(users.map((u) => [u._id.toString(), u]));
  const titles = new Map(listings.map((l) => [l._id.toString(), l.title]));
  return rows.map((p) => {
    const source = KIND_TO_SOURCE[p.kind];
    const u = byUser.get(p.user.toString());
    return {
      id: p._id.toString(),
      tranId: p.tranId,
      paidAt: p.paidAt ?? p.createdAt,
      payer: {
        id: p.user.toString(),
        name: u?.name ?? 'Deleted user',
        phone: u?.phone ?? null,
        email: u?.email ?? null,
        role: OWNER_SOURCES.includes(source) ? 'owner' : 'user',
      },
      source,
      sourceLabel: REVENUE_SOURCE_LABELS[source],
      item: itemOf(p, titles),
      listingId: p.listing ? p.listing.toString() : null,
      amountBdt: p.amountBdt,
      provider: p.provider,
      status: p.status,
    };
  });
}

export async function revenueLedger(query) {
  const filter = await ledgerFilter(query);
  const { page, limit } = query;
  const [rows, total, sum] = await Promise.all([
    Payment.find(filter)
      .sort({ paidAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: filter },
      { $group: { _id: null, amount: { $sum: '$amountBdt' } } },
    ]),
  ]);
  return { items: await ledgerRows(rows), total, page, limit, totalAmountBdt: sum[0]?.amount ?? 0 };
}

/** Spreadsheet cells that start with these could run as formulas when the CSV is opened. */
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The filtered ledger as CSV (up to 10,000 rows, newest first). */
export async function revenueCsv(query) {
  const filter = await ledgerFilter(query);
  const rows = await ledgerRows(
    await Payment.find(filter).sort({ paidAt: -1, _id: -1 }).limit(10_000).lean(),
  );
  const head = [
    'Paid at (UTC)',
    'Transaction ID',
    'Payer',
    'Phone',
    'Email',
    'Role',
    'Source',
    'Item',
    'Amount (BDT)',
    'Status',
    'Gateway',
  ];
  const lines = rows.map((r) =>
    [
      new Date(r.paidAt).toISOString(),
      r.tranId,
      r.payer.name,
      r.payer.phone,
      r.payer.email,
      r.payer.role,
      r.sourceLabel,
      r.item,
      r.amountBdt,
      r.status,
      r.provider,
    ]
      .map(csvCell)
      .join(','),
  );
  return [head.join(','), ...lines].join('\r\n');
}
