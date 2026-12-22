import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeDollarSign,
  CalendarX,
  ChevronLeft,
  ChevronRight,
  Rocket,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { OWNER_PLAN_SLUGS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { StatCard } from '@/components/ui/dashboard';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState, LoadingState, Skeleton, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { useToast } from '@/components/ui/toastContext';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { formatBdt, formatDate } from '@/lib/formatters';
import { msg, translateText } from '@/i18n';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const STATUS_BADGE = { active: 'free', ending: 'locked', expired: 'outline', cancelled: 'danger' };

function Pager({ data, page, setPage }) {
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  if (pages <= 1) return null;
  return (
    <nav aria-label={msg('Pages')} className="flex items-center justify-center gap-3">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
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
  );
}

// ------------------------------------------------------------------ subscribers

function SubscribersTab() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('active');
  const [plan, setPlan] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [status, plan, q]);

  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (status) params.set('status', status);
  if (plan) params.set('plan', plan);
  if (q) params.set('q', q);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-owner-subs', params.toString()],
    queryFn: () => api(`/admin/owner-subscriptions?${params}`),
    placeholderData: keepPreviousData,
  });

  const cancel = useMutation({
    mutationFn: () =>
      api(`/admin/owner-subscriptions/${cancelling.id}/cancel`, {
        method: 'POST',
        body: reason.trim() ? { reason: reason.trim() } : {},
      }),
    onSuccess: (res) => {
      toast(
        msg('Plan cancelled for {value}. {unpublished} listing(s) unpublished.', {
          value: cancelling.owner?.name,
          unpublished: res.unpublished,
        }),
      );
      setCancelling(null);
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['admin-owner-subs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-owner-overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin-owner-tx'] });
    },
    onError: (err) => toast(err.message, { variant: 'error' }),
  });

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={msg('Search owners')}
            placeholder={msg('Owner name, phone or email')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <NativeSelect
          aria-label={msg('Status')}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{msg('All statuses')}</option>
          <option value="active">{msg('Active')}</option>
          <option value="expired">{msg('Expired')}</option>
          <option value="cancelled">{msg('Cancelled')}</option>
        </NativeSelect>
        <NativeSelect
          aria-label={msg('Plan')}
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
        >
          <option value="">{msg('All plans')}</option>
          {OWNER_PLAN_SLUGS.filter((s) => s !== 'free').map((s) => (
            <option key={s} value={s}>
              {cap(s)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {data && (
        <p className="text-sm text-muted-foreground">
          {data.total} {data.total === 1 ? 'subscription' : 'subscriptions'}
        </p>
      )}
      <ul className="grid gap-2">
        {isLoading &&
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)}
        {data?.items.map((s) => (
          <li
            key={s.id}
            className="grid gap-3 rounded-2xl border bg-card p-4 shadow-soft md:grid-cols-[minmax(0,1.4fr)_7rem_minmax(0,1.2fr)_7rem_auto] md:items-center"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{s.owner?.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {[s.owner?.phone, s.owner?.email].filter(Boolean).join(' · ')}
              </p>
            </div>
            <span className="font-semibold">{cap(s.planSlug)}</span>
            <div className="text-xs text-muted-foreground">
              {formatDate(s.startedAt)} → {formatDate(s.expiresAt)}
              {s.scheduledDowngrade && (
                <span className="block">
                  {msg('Downgrade to')} {cap(s.scheduledDowngrade)} {msg('scheduled')}
                </span>
              )}
              {s.endReason && <span className="block">{s.endReason}</span>}
            </div>
            <Badge variant={STATUS_BADGE[s.status] ?? 'outline'} className="w-fit">
              {s.status === 'ending' ? msg('Ending now') : cap(s.status)}
              {s.status === 'active' && s.cancelledAt ? msg(' (won’t renew)') : ''}
            </Badge>
            {s.status === 'active' ? (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive md:justify-self-end"
                onClick={() => setCancelling(s)}
              >
                {msg('Cancel')}
              </Button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
      {data && data.items.length === 0 && (
        <EmptyState icon={Users} title={msg('No subscriptions match')}>
          {msg('Try another status, plan or search.')}
        </EmptyState>
      )}
      <Pager data={data} page={page} setPage={setPage} />

      <Dialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={msg('Cancel this owner’s plan now?')}
        description={cancelling ? `${cancelling.owner?.name} · ${cap(cancelling.planSlug)}` : ''}
      >
        <div className="grid gap-4 text-sm">
          <p>
            {msg(
              'The plan ends immediately and the owner moves to Free. Listings over the Free limit are unpublished (saved, not deleted). No payment is refunded automatically.',
            )}
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="cancel-reason">{msg('Reason (optional, recorded)')}</Label>
            <Input
              id="cancel-reason"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={msg('e.g. Payment chargeback')}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setCancelling(null)}>
              {msg('Keep plan')}
            </Button>
            <Button
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {cancel.isPending && <Spinner />} {msg('Cancel plan now')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

// ------------------------------------------------------------------ history

const TX_LABEL = {
  subscribe: msg('Subscribed'),
  upgrade: msg('Upgraded'),
  downgrade: msg('Downgrade'),
  renewal: msg('Renewed'),
  cancellation: msg('Cancelled'),
};

function HistoryTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-owner-tx', page],
    queryFn: () => api(`/admin/owner-subscriptions/transactions?page=${page}&limit=30`),
    placeholderData: keepPreviousData,
  });
  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;
  if (!data.items.length)
    return (
      <EmptyState icon={BadgeDollarSign} title={msg('No plan activity yet')}>
        {msg('Subscriptions, upgrades and downgrades will show here.')}
      </EmptyState>
    );
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">{msg('Date')}</th>
              <th className="px-4 py-2 font-medium">{msg('Owner')}</th>
              <th className="px-4 py-2 font-medium">{msg('Change')}</th>
              <th className="px-4 py-2 text-right font-medium">{msg('Amount')}</th>
              <th className="px-4 py-2 font-medium">{msg('Status')}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((t) => (
              <tr key={t.id} className="border-t align-top">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                  {formatDate(t.createdAt)}
                </td>
                <td className="px-4 py-2.5">
                  <span className="font-medium">{t.owner?.name}</span>
                  <span className="block text-xs text-muted-foreground">{t.owner?.phone}</span>
                </td>
                <td className="px-4 py-2.5">
                  {TX_LABEL[t.type]} {t.planSlug && <strong>· {cap(t.planSlug)}</strong>}
                  {t.note && <span className="block text-xs text-muted-foreground">{t.note}</span>}
                  {t.by && (
                    <span className="block text-xs text-muted-foreground">
                      {msg('by {by}', { by: t.by })}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {t.amountBdt ? formatBdt(t.amountBdt) : '—'}
                </td>
                <td className="px-4 py-2.5">
                  <Badge
                    variant={
                      t.status === 'paid' ? 'free' : t.status === 'failed' ? 'danger' : 'outline'
                    }
                  >
                    {t.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager data={data} page={page} setPage={setPage} />
    </div>
  );
}

// ------------------------------------------------------------------ plan configuration

const NUM_FIELDS = [
  ['priceBdt', msg('Price (৳ / 30 days)')],
  ['activeListingLimit', msg('Active listings')],
  ['maxImagesPerListing', msg('Photos per listing (max 30)')],
  ['maxVideosPerListing', msg('Videos per listing')],
  ['maxManagers', msg('Managers')],
];

function PlanConfigCard({ plan }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const initial = () => ({
    ...Object.fromEntries(NUM_FIELDS.map(([k]) => [k, String(plan[k])])),
    prioritySupport: plan.prioritySupport,
    isActive: plan.isActive,
    note: '',
  });
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const isFree = plan.slug === 'free';
  const changed =
    NUM_FIELDS.some(([k]) => Number(form[k]) !== plan[k]) ||
    form.prioritySupport !== plan.prioritySupport ||
    form.isActive !== plan.isActive;

  const save = useMutation({
    mutationFn: () =>
      api(`/admin/owner-subscriptions/plans/${plan.slug}`, {
        method: 'PATCH',
        body: {
          ...Object.fromEntries(NUM_FIELDS.map(([k]) => [k, Number(form[k])])),
          prioritySupport: form.prioritySupport,
          isActive: form.isActive,
          note: form.note,
        },
      }),
    onSuccess: () => {
      setErrors({});
      setForm((f) => ({ ...f, note: '' }));
      queryClient.invalidateQueries({ queryKey: ['admin-owner-plans'] });
      queryClient.invalidateQueries({ queryKey: ['admin-owner-overview'] });
      toast(msg('{name} plan saved.', { name: plan.name }));
    },
    onError: (err) =>
      setErrors(
        err instanceof ApiError && err.details?.length
          ? Object.fromEntries(err.details.map((d) => [d.path, d.message]))
          : { form: err.message },
      ),
  });

  return (
    <form
      className={cn(
        'grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-soft',
        !plan.isActive && 'border-dashed',
      )}
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{translateText(plan.name)}</h3>
        <Badge variant={plan.isActive ? 'free' : 'outline'}>
          {plan.isActive ? msg('On sale') : msg('Off')}
        </Badge>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {NUM_FIELDS.map(([k, label]) => (
          <div key={k} className="grid gap-1">
            <Label htmlFor={`${plan.slug}-${k}`} className="text-xs">
              {label}
            </Label>
            <Input
              id={`${plan.slug}-${k}`}
              inputMode="numeric"
              value={form[k]}
              disabled={isFree && k === 'priceBdt'}
              onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
              aria-invalid={Boolean(errors[k])}
            />
            {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
          </div>
        ))}
      </div>
      <CheckboxField
        id={`${plan.slug}-priority`}
        label={msg('Priority support')}
        checked={form.prioritySupport}
        onChange={(e) => setForm((f) => ({ ...f, prioritySupport: e.target.checked }))}
      />
      <CheckboxField
        id={`${plan.slug}-active`}
        label={isFree ? msg('Available (Free is always on)') : msg('Available to owners')}
        checked={form.isActive}
        disabled={isFree}
        onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
      />
      <div className="grid gap-1">
        <Label htmlFor={`${plan.slug}-note`} className="text-xs">
          {msg('Reason for the change (required)')}
        </Label>
        <Input
          id={`${plan.slug}-note`}
          maxLength={200}
          value={form.note}
          onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
          aria-invalid={Boolean(errors.note)}
        />
        {errors.note && <p className="text-xs text-destructive">{errors.note}</p>}
      </div>
      {errors.form && <Alert variant="destructive">{errors.form}</Alert>}
      <p className="text-xs text-muted-foreground">
        {msg(
          'New limits apply to owners on this plan straight away. Lowering a limit doesn’t unpublish anything now; owners just can’t add more until they are under it.',
        )}
      </p>
      <Button type="submit" disabled={!changed || save.isPending}>
        {save.isPending && <Spinner />} {msg('Save {name}', { name: plan.name })}
      </Button>
    </form>
  );
}

function PlansTab() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-owner-plans'],
    queryFn: () => api('/admin/owner-subscriptions/plans'),
    select: (d) => d.plans,
  });
  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {data.map((p) => (
        <PlanConfigCard
          key={`${p.slug}-${p.priceBdt}-${p.isActive}-${p.activeListingLimit}`}
          plan={p}
        />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ page

const TABS = [
  { key: 'subs', label: msg('Subscribers') },
  { key: 'history', label: msg('Upgrade / downgrade & payments') },
  { key: 'plans', label: msg('Plan configuration') },
];

export default function AdminOwnerSubscriptionsPage() {
  const [tab, setTab] = useState('subs');
  const { data: o } = useQuery({
    queryKey: ['admin-owner-overview'],
    queryFn: () => api('/admin/owner-subscriptions/overview'),
  });

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Owner subscriptions')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Owner plans and featured boosts. Separate from seeker unlock fees and credit plans.',
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={msg('Total subscribers')}
          value={o?.totalSubscribers}
          icon={Users}
          loading={!o}
        />
        <StatCard
          label={msg('Active subscriptions')}
          value={o?.activeSubscriptions}
          icon={UserCheck}
          tone="success"
          loading={!o}
        />
        <StatCard
          label={msg('Expired / cancelled')}
          value={o?.expiredSubscriptions}
          icon={CalendarX}
          tone="muted"
          loading={!o}
        />
        <StatCard
          label={msg('Revenue (last 30 days)')}
          value={o ? formatBdt(o.monthlyRevenueBdt) : undefined}
          hint={
            o
              ? msg('+ {bdt} featured boosts', { bdt: formatBdt(o.monthlyFeaturedRevenueBdt) })
              : undefined
          }
          icon={BadgeDollarSign}
          tone="info"
          loading={!o}
        />
      </div>

      {o && (
        <section
          aria-labelledby="breakdown-title"
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-soft sm:p-5"
        >
          <h2 id="breakdown-title" className="font-semibold">
            {msg('Owners per plan')}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {o.planBreakdown.map((p) => (
              <li
                key={p.slug}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl bg-secondary/50 px-3 py-2.5 text-sm',
                  !p.isActive && 'opacity-60',
                )}
              >
                <span className="font-medium">
                  {translateText(p.name)}
                  {!p.isActive && <span className="text-xs font-normal"> {msg('(off)')}</span>}
                </span>
                <span className="text-lg font-bold">{p.subscribers}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Rocket className="size-3.5" aria-hidden />{' '}
            {msg('Free counts every owner without a paid plan.')}
          </p>
        </section>
      )}

      <div
        role="tablist"
        aria-label={msg('Sections')}
        className="-mx-1 flex gap-1 overflow-x-auto px-1"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
              tab === t.key
                ? 'bg-primary text-primary-foreground shadow-soft'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'subs' && <SubscribersTab />}
      {tab === 'history' && <HistoryTab />}
      {tab === 'plans' && <PlansTab />}
    </div>
  );
}
