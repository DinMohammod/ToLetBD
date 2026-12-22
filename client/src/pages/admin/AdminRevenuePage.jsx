import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeDollarSign,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Receipt,
  Search,
  SearchX,
  Table2,
  UserRound,
  Wallet,
} from 'lucide-react';
import { REVENUE_SOURCE_LABELS, REVENUE_SOURCES } from '@pp/shared';
import { Legend, SourceShareList, StackedTrendChart } from '@/components/admin/RevenueCharts';
import { SERIES, taka } from '@/lib/revenue';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/dashboard';
import { EmptyState, Skeleton, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { useToast } from '@/components/ui/toastContext';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { formatDateTime, formatNumber } from '@/lib/formatters';
import { msg } from '@/i18n';

const PERIODS = [
  {
    key: 'daily',
    label: msg('Daily'),
    window: msg('last 30 days'),
    previous: msg('previous 30 days'),
  },
  {
    key: 'monthly',
    label: msg('Monthly'),
    window: msg('last 12 months'),
    previous: msg('previous 12 months'),
  },
  {
    key: 'yearly',
    label: msg('Yearly'),
    window: msg('last 5 years'),
    previous: msg('previous 5 years'),
  },
];
const SOURCE_PILLS = [
  { key: 'all', label: msg('All') },
  { key: 'user_unlock', label: msg('User Unlocks') },
  { key: 'user_subscription', label: msg('User Plans') },
  { key: 'owner_subscription', label: msg('Owner Plans') },
  { key: 'featured_addon', label: msg('Featured Ads') },
];

function Pills({ items, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          role="tab"
          aria-selected={value === i.key}
          onClick={() => onChange(i.key)}
          className={cn(
            'rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
            value === i.key
              ? 'bg-primary text-primary-foreground shadow-soft'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
          )}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

/** "+12% vs previous 30 days", with an arrow so the direction never relies on colour. */
function Change({ value, previous }) {
  if (value === null || value === undefined) return <>{msg('New this period')}</>;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon className="size-3.5" aria-hidden />
      {value > 0 ? '+' : ''}
      {msg('{value}% vs {previous}', { value, previous })}
    </span>
  );
}

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ------------------------------------------------------------------ ledger

function Ledger({ range }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [source, setSource] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(search.trim());
  useEffect(() => setPage(1), [q, role, source, status, range.from, range.to]);

  const filters = new URLSearchParams({ role, source, status });
  if (q) filters.set('search', q);
  if (range.from && range.to) {
    filters.set('from', range.from);
    filters.set('to', range.to);
  }
  const params = new URLSearchParams(filters);
  params.set('page', String(page));
  params.set('limit', '20');
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['admin-revenue-ledger', params.toString()],
    queryFn: () => api(`/admin/revenue/transactions?${params}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await api(`/admin/revenue/export?${filters}`, { as: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `toletbd-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast(msg('CSV downloaded.'));
    } catch (err) {
      toast(err.message, { variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-labelledby="ledger-title" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="ledger-title" className="text-lg font-semibold">
            {msg('Transaction ledger')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {msg('Every paid or refunded payment from users and owners, newest first')}
            {range.from ? ` (${range.from} to ${range.to})` : ''}.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={exporting} onClick={exportCsv}>
          {exporting ? <Spinner /> : <Download aria-hidden />} {msg('Export CSV')}
        </Button>
      </div>

      <div className="grid gap-2 rounded-2xl border bg-card p-3 shadow-soft sm:grid-cols-[minmax(0,1fr)_9rem_12rem_9rem] sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={msg('Search transactions')}
            placeholder={msg('Payer name, phone, email or transaction ID')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <NativeSelect
          aria-label={msg('Payer role')}
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="all">{msg('All payers')}</option>
          <option value="user">{msg('Users')}</option>
          <option value="owner">{msg('Owners')}</option>
        </NativeSelect>
        <NativeSelect
          aria-label={msg('Source')}
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="all">{msg('All sources')}</option>
          {REVENUE_SOURCES.map((s) => (
            <option key={s} value={s}>
              {msg(REVENUE_SOURCE_LABELS[s])}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={msg('Status')}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">{msg('Paid & refunded')}</option>
          <option value="paid">{msg('Paid')}</option>
          <option value="refunded">{msg('Refunded')}</option>
        </NativeSelect>
      </div>

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {data && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {formatNumber(data.total)} {data.total === 1 ? 'transaction' : 'transactions'} ·{' '}
          {taka(data.totalAmountBdt)}
        </p>
      )}

      <div
        className={cn(
          'overflow-x-auto rounded-2xl border bg-card shadow-soft transition-opacity',
          isFetching && !isLoading && 'opacity-60',
        )}
      >
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">{msg('Date')}</th>
              <th className="px-4 py-2.5 font-medium">{msg('Transaction ID')}</th>
              <th className="px-4 py-2.5 font-medium">{msg('Payer')}</th>
              <th className="px-4 py-2.5 font-medium">{msg('Source')}</th>
              <th className="px-4 py-2.5 font-medium">{msg('Item / plan')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Amount')}</th>
              <th className="px-4 py-2.5 font-medium">{msg('Status')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading &&
              [0, 1, 2, 3, 4].map((i) => (
                <tr key={i} className="border-t">
                  <td colSpan={7} className="px-4 py-3">
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))}
            {data?.items.map((t) => (
              <tr key={t.id} className="border-t align-top">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                  {formatDateTime(t.paidAt)}
                </td>
                <td className="px-4 py-2.5 font-mono text-xs">{t.tranId}</td>
                <td className="px-4 py-2.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{t.payer.name}</span>
                    <Badge variant={t.payer.role === 'owner' ? 'visit' : 'secondary'}>
                      {t.payer.role === 'owner' ? msg('Owner') : msg('User')}
                    </Badge>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t.payer.phone || t.payer.email}
                  </span>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-sm"
                      style={{ background: SERIES.find((s) => s.source === t.source)?.color }}
                      aria-hidden
                    />
                    {t.sourceLabel}
                  </span>
                </td>
                <td className="max-w-56 px-4 py-2.5">
                  <span className="line-clamp-2">{t.item}</span>
                </td>
                <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                  {taka(t.amountBdt)}
                </td>
                <td className="px-4 py-2.5">
                  <Badge variant={t.status === 'refunded' ? 'danger' : 'free'}>
                    {t.status === 'refunded' ? msg('Refunded') : msg('Paid')}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && data.items.length === 0 && (
        <EmptyState icon={SearchX} title={msg('No transactions match')}>
          {msg('Try another search, source or date range.')}
        </EmptyState>
      )}
      {data && pages > 1 && (
        <nav aria-label={msg('Pages')} className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft aria-hidden /> {msg('Previous')}
          </Button>
          <span className="text-sm text-muted-foreground">
            {msg('Page {page} of {pages}', { page, pages })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            {msg('Next')} <ChevronRight aria-hidden />
          </Button>
        </nav>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ page

export default function AdminRevenuePage() {
  const [period, setPeriod] = useState('monthly');
  const [source, setSource] = useState('all');
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [range, setRange] = useState({ from: '', to: '' });
  const [tableView, setTableView] = useState(false);
  const p = PERIODS.find((x) => x.key === period);
  const custom = Boolean(range.from && range.to);

  const rangeQs = custom ? `&from=${range.from}&to=${range.to}` : '';
  const summary = useQuery({
    queryKey: ['admin-revenue-summary', period, range.from, range.to],
    queryFn: () => api(`/admin/revenue/summary?period=${period}${rangeQs}`),
    placeholderData: keepPreviousData,
  });
  const chart = useQuery({
    queryKey: ['admin-revenue-chart', period, source, range.from, range.to],
    queryFn: () => api(`/admin/revenue/chart?granularity=${period}&source=${source}${rangeQs}`),
    placeholderData: keepPreviousData,
  });
  const s = summary.data;
  const series = source === 'all' ? SERIES : SERIES.filter((x) => x.source === source);
  const windowLabel = custom ? `${range.from} to ${range.to}` : p.window;
  const previousLabel = custom ? msg('previous period') : p.previous;
  const hasIncome = chart.data?.buckets.some((b) => b.total > 0);

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">{msg('Revenue & Income Analytics')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {msg(
              'Every payment from users and owners: unlocks, packs, owner plans and featured boosts. Times are Bangladesh time.',
            )}
          </p>
        </div>
        <Pills items={PERIODS} value={period} onChange={setPeriod} label={msg('Time frame')} />
      </div>

      <form
        className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-3 shadow-soft sm:p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.from && draft.to) setRange(draft);
        }}
      >
        <label className="grid gap-1 text-xs text-muted-foreground">
          {msg('From')}
          <Input
            type="date"
            value={draft.from}
            max={draft.to || undefined}
            onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
            className="w-40"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {msg('To')}
          <Input
            type="date"
            value={draft.to}
            min={draft.from || undefined}
            onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
            className="w-40"
          />
        </label>
        <Button type="submit" size="sm" disabled={!draft.from || !draft.to}>
          {msg('Apply range')}
        </Button>
        {custom && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setRange({ from: '', to: '' });
              setDraft({ from: '', to: '' });
            }}
          >
            {msg('Clear')}
          </Button>
        )}
        <span className="ml-auto text-sm text-muted-foreground">
          {msg('Showing')} <strong className="text-foreground">{windowLabel}</strong>
        </span>
      </form>

      {summary.error && <Alert variant="destructive">{summary.error.message}</Alert>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label={msg('Total income')}
          value={s ? taka(s.totalRevenue) : undefined}
          hint={s && <Change value={s.change.totalRevenue} previous={previousLabel} />}
          icon={BadgeDollarSign}
          loading={!s}
          className="col-span-2 lg:col-span-1"
        />
        <StatCard
          label={msg('User income')}
          value={s ? taka(s.userRevenue) : undefined}
          hint={s && <Change value={s.change.userRevenue} previous={previousLabel} />}
          icon={UserRound}
          tone="info"
          loading={!s}
        />
        <StatCard
          label={msg('Owner income')}
          value={s ? taka(s.ownerRevenue) : undefined}
          hint={s && <Change value={s.change.ownerRevenue} previous={previousLabel} />}
          icon={Building2}
          tone="success"
          loading={!s}
        />
        <StatCard
          label={msg('Net income')}
          value={s ? taka(s.netRevenue) : undefined}
          hint={s && msg('Refunds {taka}', { taka: taka(s.refunds) })}
          icon={Wallet}
          tone="warning"
          loading={!s}
        />
        <StatCard
          label={msg('Paid transactions')}
          value={s ? formatNumber(s.transactions) : undefined}
          hint={s && <Change value={s.change.transactions} previous={previousLabel} />}
          icon={Receipt}
          tone="muted"
          loading={!s}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="trend-title"
          className="grid min-w-0 content-start gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="trend-title" className="font-semibold">
              {msg('Income over time')}
              <span className="font-normal text-muted-foreground">
                · {p.label.toLowerCase()}, {windowLabel}
              </span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={tableView}
              onClick={() => setTableView((v) => !v)}
            >
              <Table2 aria-hidden /> {tableView ? msg('Show chart') : msg('Show table')}
            </Button>
          </div>
          <Pills
            items={SOURCE_PILLS}
            value={source}
            onChange={setSource}
            label={msg('Income stream')}
          />
          {series.length > 1 && <Legend series={series} />}
          {chart.error && <Alert variant="destructive">{chart.error.message}</Alert>}
          {!chart.data ? (
            <Skeleton className="h-[280px] w-full rounded-xl" />
          ) : tableView ? (
            <div className="max-h-[320px] overflow-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">
                      {{ daily: msg('Day'), monthly: msg('Month'), yearly: msg('Year') }[period]}
                    </th>
                    {series.map((x) => (
                      <th key={x.field} className="px-3 py-2 text-right font-medium">
                        {x.label}
                      </th>
                    ))}
                    {series.length > 1 && (
                      <th className="px-3 py-2 text-right font-medium">{msg('Total')}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {chart.data.buckets.map((b) => (
                    <tr key={b.key} className="border-t">
                      <td className="px-3 py-1.5">{b.label}</td>
                      {series.map((x) => (
                        <td key={x.field} className="px-3 py-1.5 text-right tabular-nums">
                          {taka(b[x.field])}
                        </td>
                      ))}
                      {series.length > 1 && (
                        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                          {taka(series.reduce((n, x) => n + b[x.field], 0))}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !hasIncome ? (
            <EmptyState icon={BadgeDollarSign} title={msg('No income in this period')}>
              {msg('Payments will show here as soon as they are confirmed.')}
            </EmptyState>
          ) : (
            <StackedTrendChart buckets={chart.data.buckets} series={series} />
          )}
        </section>

        <section
          aria-labelledby="share-title"
          className="grid content-start gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5"
        >
          <div>
            <h2 id="share-title" className="font-semibold">
              {msg('Where income comes from')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {msg('Share of total income, {windowLabel}.', { windowLabel })}
            </p>
          </div>
          {s ? (
            <>
              <SourceShareList bySource={s.bySource} total={s.totalRevenue} />
              <div className="grid grid-cols-2 gap-2 border-t pt-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">{msg('Users')}</p>
                  <p className="font-semibold tabular-nums">{taka(s.userRevenue)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{msg('Owners')}</p>
                  <p className="font-semibold tabular-nums">{taka(s.ownerRevenue)}</p>
                </div>
              </div>
            </>
          ) : (
            <Skeleton className="h-40 w-full rounded-xl" />
          )}
        </section>
      </div>

      <Ledger range={range} />
    </div>
  );
}
