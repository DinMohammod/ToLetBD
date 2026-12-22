import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeDollarSign,
  ChevronDown,
  Coins,
  KeyRound,
  RotateCcw,
  Search,
  Undo2,
  Users,
} from 'lucide-react';
import { CREDIT_REFUND_REASONS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { StatCard } from '@/components/ui/dashboard';
import { Dialog } from '@/components/ui/dialog';
import { LoadingState, Skeleton, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toastContext';
import { ApiError, api } from '@/lib/api';
import { CategoryPacksAdmin } from '@/components/admin/CategoryPacksAdmin';
import { AdminNav } from './AdminNav';
import { formatBdt, formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

// ------------------------------------------------------------------ refund tool

function RefundDialog({ user, unlock, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('wrong_contact');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(String(unlock?.amountBdt ?? ''));
  const [error, setError] = useState('');
  useEffect(() => {
    setAmount(String(unlock?.amountBdt ?? ''));
    setNote('');
    setError('');
  }, [unlock]);

  const refund = useMutation({
    mutationFn: () =>
      api('/admin/credit-refund', {
        method: 'POST',
        body: {
          userId: user.id,
          listingId: unlock.listingId,
          reason,
          note,
          amountBdt: Number(amount),
        },
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-credit', user.id] });
      queryClient.invalidateQueries({ queryKey: ['admin-subscription-stats'] });
      toast(
        msg('Refunded {bdt} to {name}. New balance {bdt2}.', {
          bdt: formatBdt(res.refundedBdt),
          name: user.name,
          bdt2: formatBdt(res.remainingCredit),
        }),
      );
      onClose();
    },
    onError: (err) => setError(err.details?.[0]?.message || err.message),
  });

  return (
    <Dialog
      open={Boolean(unlock)}
      onClose={onClose}
      title={msg('Refund credit')}
      description={unlock ? `${user.name} · ${unlock.title}` : ''}
    >
      {unlock && (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            refund.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="refund-reason">{msg('Reason')}</Label>
            <NativeSelect
              id="refund-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {Object.entries(CREDIT_REFUND_REASONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="refund-amount">
              {msg('Amount (max {bdt})', { bdt: formatBdt(unlock.amountBdt) })}
            </Label>
            <Input
              id="refund-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="refund-note">
              {msg('Admin note (shown in the user’s credit history)')}
            </Label>
            <Textarea
              id="refund-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={msg('e.g. Both phone numbers were switched off; confirmed by our call.')}
            />
          </div>
          {error && <Alert variant="destructive">{error}</Alert>}
          <p className="text-xs text-muted-foreground">
            {msg(
              'The credit goes back into the user’s active plan. One refund per unlock; never cash.',
            )}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              {msg('Cancel')}
            </Button>
            <Button type="submit" disabled={refund.isPending || note.trim().length < 5}>
              {refund.isPending ? <Spinner /> : <Undo2 aria-hidden />}{' '}
              {msg('Refund {bdt}', { bdt: formatBdt(Number(amount) || 0) })}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function UserCredit({ userId }) {
  const [refunding, setRefunding] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-user-credit', userId],
    queryFn: () => api(`/admin/subscriptions/users/${userId}/credit`),
  });
  if (isLoading) return <LoadingState className="justify-start py-2" />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;
  const { user, subscription: sub, creditUnlocks } = data;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent/60 p-3 text-sm">
        <div>
          <p className="font-medium">{user.name}</p>
          <p className="text-xs text-muted-foreground">
            {[user.phone, user.email].filter(Boolean).join(' · ')}
          </p>
        </div>
        {sub ? (
          <p className="text-right">
            <span className="font-semibold capitalize">{sub.planSlug}</span> ·{' '}
            <strong className="text-primary">{formatBdt(sub.remainingCredit)}</strong> {msg('left')}
            <span className="block text-xs text-muted-foreground">
              {msg('until {date}', { date: formatDate(sub.expiresAt) })}
            </span>
          </p>
        ) : (
          <Badge variant="outline">{msg('No active plan: refunds need one')}</Badge>
        )}
      </div>
      {creditUnlocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{msg('No unlocks paid with credit.')}</p>
      ) : (
        <ul className="grid gap-2">
          {creditUnlocks.map((u) => (
            <li
              key={u.listingId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{u.title}</p>
                <p className="text-xs text-muted-foreground">
                  {msg('{bdt} credit · {date}', {
                    bdt: formatBdt(u.amountBdt),
                    date: formatDate(u.unlockedAt),
                  })}
                </p>
              </div>
              {u.refundedAt ? (
                <Badge variant="free">
                  {msg('Refunded {date}', { date: formatDate(u.refundedAt) })}
                </Badge>
              ) : (
                <Button size="sm" variant="outline" disabled={!sub} onClick={() => setRefunding(u)}>
                  <Undo2 aria-hidden /> {msg('Refund')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <RefundDialog user={user} unlock={refunding} onClose={() => setRefunding(null)} />
    </div>
  );
}

function RefundTool() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  const { data, isFetching } = useQuery({
    queryKey: ['admin-users', 'refund-search', q],
    queryFn: () => api(`/admin/users?search=${encodeURIComponent(q)}&limit=6`),
    enabled: q.length >= 2,
  });

  return (
    <section
      aria-labelledby="refund-title"
      className="grid gap-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-6"
    >
      <div>
        <h2 id="refund-title" className="flex items-center gap-2 text-lg font-semibold">
          <Undo2 className="size-5 text-primary" aria-hidden /> {msg('Refund credit')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'For a wrong charge, a verified fake listing or wrong contact details. Find the user, then pick the unlock.',
          )}
        </p>
      </div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={msg('Find a user')}
          placeholder={msg('Name, phone or email')}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPicked(null);
          }}
          className="pl-9"
        />
      </div>
      {!picked && q.length >= 2 && (
        <ul className="grid gap-1.5">
          {isFetching && !data && <Skeleton className="h-10 w-full" />}
          {data?.items.length === 0 && (
            <li className="text-sm text-muted-foreground">{msg('No users match.')}</li>
          )}
          {data?.items.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => setPicked(u.id)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent/50"
              >
                <span className="font-medium">{u.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[u.phone, u.email].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && <UserCredit userId={picked} />}
    </section>
  );
}

// ------------------------------------------------------------------ page

export default function AdminSubscriptionsPage() {
  const stats = useQuery({
    queryKey: ['admin-subscription-stats'],
    queryFn: () => api('/admin/subscriptions/stats'),
  });
  const s = stats.data;

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Seeker packs & credit')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Category packs for people looking for a property, plus refunds and numbers for the old credit plans (no longer sold; credit already bought works until it expires).',
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={msg('Active subscribers')}
          value={s?.activeSubscribers}
          icon={Users}
          loading={!s}
        />
        <StatCard
          label={msg('Credit in wallets')}
          value={s ? formatBdt(s.creditInWallets) : undefined}
          icon={Coins}
          tone="info"
          loading={!s}
        />
        <StatCard
          label={msg('Plan revenue')}
          value={s ? formatBdt(s.planRevenueBdt) : undefined}
          hint={s ? `${s.planPayments} payments` : undefined}
          icon={BadgeDollarSign}
          tone="success"
          loading={!s}
        />
        <StatCard
          label={msg('Unlocks with credit')}
          value={s?.creditUnlocks}
          icon={KeyRound}
          tone="warning"
          loading={!s}
        />
      </div>

      <section aria-labelledby="packs-title" className="grid gap-3">
        <div>
          <h2 id="packs-title" className="text-lg font-semibold">
            {msg('Category packs')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {msg('Free unlocks for one property type each. Single unlock prices are on the')}
            <Link to="/admin/pricing" className="font-medium text-primary hover:underline">
              {msg('Pricing')}
            </Link>
            {msg('tab.')}
          </p>
        </div>
        <CategoryPacksAdmin />
      </section>

      <RefundTool />
    </div>
  );
}
