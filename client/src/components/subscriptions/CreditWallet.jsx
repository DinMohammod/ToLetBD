import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Crown, History, RefreshCw, Wallet } from 'lucide-react';
import { CREDIT_TX_LABELS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState, Skeleton } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toastContext';
import { api } from '@/lib/api';
import { useMySubscription } from '@/lib/subscriptions';
import { cn } from '@/lib/utils';
import { formatBdt, formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

/** Taka amount; unlike formatBdt, 0 reads as ৳0, not Free. */

/** An accessible on/off switch. */
function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-150 disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-muted-foreground/30',
      )}
    >
      <span
        className={cn(
          'inline-block size-5 rounded-full bg-white shadow-soft transition-transform duration-150',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </button>
  );
}

function CreditHistory({ history }) {
  if (!history.length)
    return <p className="text-sm text-muted-foreground">{msg('No credit activity yet.')}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[34rem] text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{msg('Date')}</th>
            <th className="px-3 py-2 font-medium">{msg('Activity')}</th>
            <th className="px-3 py-2 text-right font-medium">{msg('Credit')}</th>
            <th className="px-3 py-2 text-right font-medium">{msg('Balance')}</th>
          </tr>
        </thead>
        <tbody>
          {history.map((h) => (
            <tr key={h.id} className="border-t align-top">
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                {formatDate(h.createdAt)}
              </td>
              <td className="px-3 py-2.5">
                <span className="font-medium">{CREDIT_TX_LABELS[h.type] ?? h.type}</span>
                {h.listingId && (
                  <Link
                    to={`/listings/${h.listingId}`}
                    className="block truncate text-xs text-primary hover:underline"
                  >
                    {h.listingTitle}
                  </Link>
                )}
                {h.note && <span className="block text-xs text-muted-foreground">{h.note}</span>}
              </td>
              <td
                className={cn(
                  'px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums',
                  h.amount >= 0 ? 'text-success' : 'text-destructive',
                )}
              >
                {h.amount >= 0 ? '+' : '−'}
                {formatBdt(Math.abs(h.amount))}
              </td>
              <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                {formatBdt(h.balanceAfter)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Plan, remaining credit, expiry, auto-renew switch and the credit ledger. */
export function CreditWallet() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [params] = useSearchParams();
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, error } = useMySubscription();
  const payment = params.get('payment');
  const location = useLocation();

  // Coming back from checkout (/dashboard#wallet): bring the wallet into view once it has loaded.
  useEffect(() => {
    if (data && location.hash === '#wallet') {
      document.getElementById('wallet')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [data, location.hash]);

  const toggle = useMutation({
    mutationFn: (autoRenew) =>
      api('/subscriptions/auto-renew', { method: 'PATCH', body: { autoRenew } }),
    onSuccess: (res) => {
      queryClient.setQueryData(['my-subscription'], res);
      toast(res.subscription?.autoRenew ? msg('Auto-renewal is on.') : msg('Auto-renewal is off.'));
    },
    onError: (err) => toast(err.message, { variant: 'error' }),
  });

  const sub = data?.subscription;
  const last = data?.lastSubscription;
  const history = data?.history ?? [];
  const used = sub ? sub.totalCredit - sub.remainingCredit : 0;
  const daysLeft = sub
    ? Math.max(0, Math.ceil((new Date(sub.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;

  return (
    <section
      aria-labelledby="wallet-title"
      className="grid gap-5 rounded-2xl border bg-card p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Wallet className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="wallet-title" className="text-lg font-semibold">
              {msg('Unlock credit')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {msg('Monthly plans give credit you spend on unlocking contacts.')}
            </p>
          </div>
        </div>
        <Button asChild variant={sub ? 'outline' : 'default'} size="sm">
          <Link to="/subscriptions">{msg('See category packs')}</Link>
        </Button>
      </div>

      {payment === 'success' && (
        <Alert variant="success">{msg('Payment confirmed. Your plan is active.')}</Alert>
      )}
      {payment === 'failed' && (
        <Alert variant="destructive">{msg('The plan payment failed. No credit was added.')}</Alert>
      )}
      {payment === 'cancelled' && <Alert>{msg('The plan payment was cancelled.')}</Alert>}

      {isLoading && <LoadingState className="justify-start py-2" />}
      {error && <Alert variant="destructive">{error.message}</Alert>}

      {data && !sub && (
        <div className="grid gap-2 rounded-xl border border-dashed p-4 text-sm">
          <p className="font-medium">{msg('You have no active plan.')}</p>
          {last && (
            <p className="text-muted-foreground">
              {msg('Your {name} plan ended on {date}.', {
                name: last.plan.name,
                date: formatDate(last.expiresAt),
              })}
              {last.renewalFailureReason &&
                ` Automatic renewal didn't go through (${last.renewalFailureReason}), so no new credit was added.`}
            </p>
          )}
          <p className="text-muted-foreground">
            {msg(
              'You can still unlock any property with a one-time payment, or pick a plan to save.',
            )}
          </p>
        </div>
      )}

      {sub && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1 rounded-xl bg-accent/60 p-4">
            <span className="text-xs text-muted-foreground">{msg('Current plan')}</span>
            <span className="flex items-center gap-2 text-lg font-bold">
              <Crown className="size-4 text-primary" aria-hidden /> {sub.plan.name}
            </span>
            {sub.plan.prioritySupport && (
              <Badge variant="free" className="w-fit">
                {msg('Priority support')}
              </Badge>
            )}
          </div>
          <div className="grid gap-1 rounded-xl bg-accent/60 p-4">
            <span className="text-xs text-muted-foreground">{msg('Remaining credit')}</span>
            <span className="text-2xl font-bold text-primary tabular-nums">
              {formatBdt(sub.remainingCredit)}
            </span>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={msg('Credit used')}
              aria-valuemin={0}
              aria-valuemax={sub.totalCredit}
              aria-valuenow={used}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${(sub.remainingCredit / Math.max(1, sub.totalCredit)) * 100}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              {msg('of {bdt}', { bdt: formatBdt(sub.totalCredit) })}
              {sub.carryForwardCredit > 0 &&
                ` (incl. ${formatBdt(sub.carryForwardCredit)} carried)`}
            </span>
          </div>
          <div className="grid gap-1 rounded-xl bg-accent/60 p-4">
            <span className="text-xs text-muted-foreground">{msg('Valid until')}</span>
            <span className="flex items-center gap-2 font-semibold">
              <CalendarClock className="size-4 text-primary" aria-hidden />{' '}
              {formatDate(sub.expiresAt)}
            </span>
            <span className="text-xs text-muted-foreground">
              {daysLeft} {daysLeft === 1 ? 'day' : 'days'} {msg('left')}
            </span>
          </div>
        </div>
      )}

      {sub && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
          <div className="grid gap-0.5">
            <span className="flex items-center gap-2 text-sm font-medium">
              <RefreshCw className="size-4 text-primary" aria-hidden /> {msg('Auto-renewal')}
            </span>
            <span className="text-xs text-muted-foreground">
              {sub.autoRenew
                ? msg('Renews on {date}; 25% of unused credit carries over.', {
                    date: formatDate(sub.expiresAt),
                  })
                : msg('Off: unused credit expires on the last day.')}
            </span>
          </div>
          <Switch
            checked={sub.autoRenew}
            disabled={toggle.isPending}
            onChange={(v) => toggle.mutate(v)}
            label={msg('Auto-renewal')}
          />
        </div>
      )}

      {data && (
        <div className="grid gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <History className="size-4 text-primary" aria-hidden /> {msg('Unlock & credit history')}
          </h3>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <CreditHistory history={showAll ? history : history.slice(0, 8)} />
          )}
          {history.length > 8 && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? msg('Show less') : msg('Show all {length}', { length: history.length })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
