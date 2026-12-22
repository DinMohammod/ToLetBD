import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarClock,
  Check,
  Crown,
  Info,
  Rocket,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toastContext';
import { api } from '@/lib/api';
import { goToCheckout, useMyOwnerPlan, useOwnerPlans } from '@/lib/ownerPlans';
import { cn } from '@/lib/utils';
import { formatDate, formatPrice } from '@/lib/formatters';
import { msg, translateText } from '@/i18n';

const LEVEL = {
  none: '—',
  basic: msg('Basic'),
  standard: msg('Standard'),
  advanced: msg('Advanced'),
};
const TX_LABEL = {
  subscribe: msg('Subscribed'),
  upgrade: msg('Upgraded'),
  downgrade: msg('Downgrade'),
  renewal: msg('Renewed'),
  cancellation: msg('Cancelled'),
};

function planFeatures(p) {
  return [
    p.activeListingLimit === 1
      ? msg('1 active listing')
      : msg('{n} active listings', { n: p.activeListingLimit }),
    msg('{maxImagesPerListing} photos per listing', { maxImagesPerListing: p.maxImagesPerListing }),
    p.maxVideosPerListing
      ? p.maxVideosPerListing === 1
        ? msg('1 video per listing')
        : msg('{n} videos per listing', { n: p.maxVideosPerListing })
      : msg('No videos'),
    msg('Visit request management'),
    msg('Lead analytics: {value}', { value: LEVEL[p.leadAnalyticsLevel] }),
    msg('Listing performance: {value}', { value: LEVEL[p.listingPerformanceLevel] }),
    p.maxManagers === 1 ? msg('1 manager') : msg('{n} managers', { n: p.maxManagers }),
    p.prioritySupport ? msg('Priority support') : msg('Standard support'),
    ...(p.bulkManagement ? [msg('Bulk listing management')] : []),
    ...(p.advancedReporting ? [msg('Advanced reporting')] : []),
  ];
}

function PlanCard({ plan, current, cycle, onAction, busy }) {
  const isCurrent = current.slug === plan.slug;
  const cheaper = plan.priceBdt < current.priceBdt;
  const scheduled = cycle?.scheduledDowngrade === plan.slug;
  let action = null;
  if (isCurrent && plan.priceBdt > 0) action = { kind: 'renew', label: msg('Renew (+30 days)') };
  else if (!isCurrent && !cheaper)
    action = {
      kind: 'upgrade',
      label: msg('Upgrade to {name}', { name: translateText(plan.name) }),
    };
  else if (!isCurrent && cheaper && cycle && !cycle.scheduledDowngrade)
    action = { kind: 'downgrade', label: msg('Schedule downgrade') };

  return (
    <article
      className={cn(
        'grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-soft',
        isCurrent && 'border-primary ring-2 ring-primary/20',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          {plan.prioritySupport && <Crown className="size-4 text-primary" aria-hidden />}
          {translateText(plan.name)}
        </h3>
        {isCurrent && <Badge>{msg('Current plan')}</Badge>}
        {scheduled && (
          <Badge variant="outline">
            {msg('Starts {date}', { date: formatDate(cycle.expiresAt) })}
          </Badge>
        )}
      </div>
      <p className="flex items-baseline gap-1">
        <span className="text-3xl font-bold tracking-tight">{formatPrice(plan.priceBdt)}</span>
        {plan.priceBdt > 0 && (
          <span className="text-sm text-muted-foreground">{msg('/ 30 days')}</span>
        )}
      </p>
      <ul className="grid gap-1.5 text-sm">
        {planFeatures(plan).map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {f}
          </li>
        ))}
      </ul>
      {action ? (
        <Button
          className="mt-auto"
          variant={action.kind === 'downgrade' ? 'outline' : 'default'}
          disabled={busy}
          onClick={() => onAction(action.kind, plan)}
        >
          {action.kind === 'downgrade' ? (
            <ArrowDownCircle aria-hidden />
          ) : (
            <ArrowUpCircle aria-hidden />
          )}
          {action.label}
        </Button>
      ) : (
        <Button className="mt-auto" variant="outline" disabled>
          {isCurrent
            ? msg('Current plan')
            : scheduled
              ? msg('Scheduled')
              : msg('Not available now')}
        </Button>
      )}
    </article>
  );
}

export default function OwnerSubscriptionPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const payment = params.get('payment');
  const plans = useOwnerPlans();
  const mine = useMyOwnerPlan();
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');

  const act = useMutation({
    mutationFn: ({ kind, plan }) =>
      kind === 'cancel'
        ? api('/owner/subscription/cancel', { method: 'POST' })
        : api(`/owner/subscription/${kind === 'downgrade' ? 'downgrade' : 'subscribe'}`, {
            method: 'POST',
            body: { plan: plan.slug },
          }),
    onSuccess: (res, { kind }) => {
      setConfirm(null);
      if (res.gatewayUrl) return goToCheckout(res.gatewayUrl, navigate);
      queryClient.invalidateQueries({ queryKey: ['my-owner-plan'] });
      toast(kind === 'cancel' ? msg('Renewal stopped.') : msg('Downgrade scheduled.'));
    },
    onError: (err) => {
      setConfirm(null);
      setError(err.message);
    },
  });

  if (plans.isLoading || mine.isLoading) return <LoadingState />;
  if (plans.error || mine.error)
    return <Alert variant="destructive">{(plans.error || mine.error).message}</Alert>;

  const { plan: current, cycle, usage, history, featured } = mine.data;
  const pct = Math.min(100, (usage.activeListings / usage.activeListingLimit) * 100);
  const onAction = (kind, plan) => {
    setError('');
    setConfirm({ kind, plan });
  };

  return (
    <div className="grid gap-6 sm:gap-8">
      <PageHeader
        title={cycle ? msg('My Plan') : msg('Plan')}
        description={msg(
          'How many listings you can keep live, and the tools you get. Separate from what seekers pay to unlock contacts.',
        )}
      />

      {payment === 'success' && (
        <Alert variant="success">{msg('Payment confirmed. Your plan is updated.')}</Alert>
      )}
      {payment === 'failed' && (
        <Alert variant="destructive">{msg('The payment failed. Nothing changed.')}</Alert>
      )}
      {payment === 'cancelled' && <Alert>{msg('The payment was cancelled.')}</Alert>}
      {error && <Alert variant="destructive">{error}</Alert>}

      <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-6 md:grid-cols-[1fr_1.4fr] md:items-center">
        <div className="grid gap-1">
          <span className="text-xs text-muted-foreground">{msg('Current plan')}</span>
          <span className="flex items-center gap-2 text-2xl font-bold">
            <Crown className="size-5 text-primary" aria-hidden /> {translateText(current.name)}
          </span>
          {cycle ? (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarClock className="size-4" aria-hidden />
              {cycle.cancelledAt ? msg('Ends') : msg('Valid until')} {formatDate(cycle.expiresAt)}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">
              {msg('Free forever. Upgrade any time.')}
            </span>
          )}
          {cycle?.scheduledDowngrade && (
            <span className="text-sm">
              {msg('Moves to')} <strong className="capitalize">{cycle.scheduledDowngrade}</strong>
              {msg('on {date}', { date: formatDate(cycle.expiresAt) })}
              {cycle.scheduledDowngradePaid ? msg(' (paid)') : ''}.
            </span>
          )}
          {cycle && !cycle.cancelledAt && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 justify-self-start text-destructive"
              onClick={() => onAction('cancel', current)}
            >
              <X aria-hidden /> {msg('Cancel plan')}
            </Button>
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{msg('Active listings')}</span>
            <span>
              <strong className="text-lg">{usage.activeListings}</strong> /{' '}
              {usage.activeListingLimit}
            </span>
          </div>
          <div
            className="h-3 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={msg('Active listings used')}
            aria-valuemin={0}
            aria-valuemax={usage.activeListingLimit}
            aria-valuenow={usage.activeListings}
          >
            <div
              className={cn(
                'h-full rounded-full transition-all',
                pct >= 100 ? 'bg-warning' : 'bg-primary',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {pct >= 100
              ? msg('You are at your limit. Upgrade, or mark a listing rented, to add another.')
              : msg('{value} more can go live.', {
                  value: usage.activeListingLimit - usage.activeListings,
                })}
            {usage.hiddenByPlan > 0 && (
              <>
                {msg(
                  '{hiddenByPlan} listing(s) were unpublished when a plan ended; they are saved in',
                  { hiddenByPlan: usage.hiddenByPlan },
                )}
                <Link to="/owner/listings" className="font-medium text-primary hover:underline">
                  {msg('My listings')}
                </Link>
                .
              </>
            )}
          </p>
        </div>
      </section>

      <section aria-labelledby="plans-title" className="grid gap-3">
        <h2 id="plans-title" className="text-lg font-semibold">
          {msg('Plans')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {plans.data.plans.map((p) => (
            <PlanCard
              key={p.slug}
              plan={p}
              current={current}
              cycle={cycle}
              onAction={onAction}
              busy={act.isPending}
            />
          ))}
        </div>
      </section>

      <section
        aria-labelledby="rules-title"
        className="grid gap-3 rounded-2xl border border-warning/40 bg-warning/5 p-5 sm:p-6"
      >
        <h2 id="rules-title" className="flex items-center gap-2 font-semibold">
          <Info className="size-4" aria-hidden /> {msg('Good to know')}
        </h2>
        <ul className="grid gap-2 text-sm">
          {plans.data.rules.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {msg(r)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="featured-title" className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="featured-title" className="flex items-center gap-2 text-lg font-semibold">
              <Rocket className="size-5 text-primary" aria-hidden />{' '}
              {msg('Featured listing add-ons')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {msg(
                'Put one listing first in search with a “Featured” badge. Paid per listing, on any plan.',
              )}
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/owner/listings">{msg('Boost a listing')}</Link>
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {plans.data.featuredPlans.map((f) => (
            <div key={f.slug} className="grid gap-1 rounded-2xl border bg-card p-4 shadow-soft">
              <span className="font-semibold">{translateText(f.name)}</span>
              <span className="text-sm text-muted-foreground">
                {msg('{durationDays} days at the top', { durationDays: f.durationDays })}
              </span>
              <span className="text-2xl font-bold text-primary">৳{f.priceBdt}</span>
            </div>
          ))}
        </div>
        {featured.length > 0 && (
          <ul className="grid gap-2 text-sm">
            {featured.map((f) => (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2"
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium capitalize">{f.planSlug}</span> · {f.listingTitle}
                </span>
                <Badge variant={f.status === 'active' ? 'verified' : 'outline'}>
                  {f.status === 'active'
                    ? msg('Until {date}', { date: formatDate(f.expiresAt) })
                    : msg('Ended')}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      {history.length > 0 && (
        <section aria-labelledby="history-title" className="grid gap-2">
          <h2 id="history-title" className="text-lg font-semibold">
            {msg('Plan history')}
          </h2>
          <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">{msg('Date')}</th>
                  <th className="px-4 py-2 font-medium">{msg('Change')}</th>
                  <th className="px-4 py-2 text-right font-medium">{msg('Amount')}</th>
                  <th className="px-4 py-2 font-medium">{msg('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-t align-top">
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      {formatDate(h.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{TX_LABEL[h.type]}</span>
                      {h.planSlug && <span className="capitalize"> · {h.planSlug}</span>}
                      {h.note && (
                        <span className="block text-xs text-muted-foreground">{h.note}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {h.amountBdt ? `৳${h.amountBdt}` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          h.status === 'paid'
                            ? 'free'
                            : h.status === 'failed'
                              ? 'danger'
                              : 'outline'
                        }
                      >
                        {h.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={
          confirm?.kind === 'cancel'
            ? msg('Cancel your plan?')
            : confirm?.kind === 'downgrade'
              ? msg('Downgrade to {value}?', { value: translateText(confirm?.plan.name) })
              : confirm?.kind === 'renew'
                ? msg('Renew {value}?', { value: translateText(confirm?.plan.name) })
                : msg('Upgrade to {value}?', { value: translateText(confirm?.plan.name) })
        }
      >
        {confirm && (
          <div className="grid gap-4 text-sm">
            {confirm.kind === 'upgrade' && (
              <p>
                {msg('{name} starts as soon as the payment is confirmed and lasts 30 days', {
                  name: translateText(confirm.plan.name),
                })}
                {cycle ? '. Your current plan ends then (no partial refund).' : '.'}
              </p>
            )}
            {confirm.kind === 'renew' && (
              <p>
                {msg('Adds 30 days after')} {cycle ? formatDate(cycle.expiresAt) : 'today'}.
              </p>
            )}
            {confirm.kind === 'downgrade' && (
              <p>
                {msg(
                  'You keep {name} until {date}, then move to {name2} ({activeListingLimit} active listings).',
                  {
                    name: translateText(current.name),
                    date: formatDate(cycle.expiresAt),
                    name2: translateText(confirm.plan.name),
                    activeListingLimit: confirm.plan.activeListingLimit,
                  },
                )}
                {confirm.plan.priceBdt > 0 && ` You pay ${formatPrice(confirm.plan.priceBdt)} now.`}
                {msg('Any listings over the new limit are unpublished then, never deleted.')}
              </p>
            )}
            {confirm.kind === 'cancel' && (
              <p>
                {msg(
                  'Your plan won’t renew. You keep it until {date}, then move to Free: one listing stays live and the rest are unpublished (kept, not deleted).',
                  { date: formatDate(cycle.expiresAt) },
                )}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setConfirm(null)}>
                {msg('Not now')}
              </Button>
              <Button
                variant={confirm.kind === 'cancel' ? 'destructive' : 'default'}
                disabled={act.isPending}
                onClick={() => act.mutate(confirm)}
              >
                {act.isPending && <Spinner />}
                {confirm.kind === 'cancel'
                  ? msg('Cancel plan')
                  : confirm.kind === 'downgrade' && confirm.plan.priceBdt === 0
                    ? msg('Schedule downgrade')
                    : msg('Pay {price}', { price: formatPrice(confirm.plan.priceBdt) })}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
