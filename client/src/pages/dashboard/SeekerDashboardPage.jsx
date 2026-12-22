import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { CalendarClock, KeyRound, Layers, Package, RefreshCw, Search, Unlock } from 'lucide-react';
import { PACK_STATUS_LABELS } from '@pp/shared';
import { useAuth } from '@/auth/context';
import { CreditWallet } from '@/components/subscriptions/CreditWallet';
import {
  MyVisitsCard,
  PaymentHistoryCard,
  SavedPropertiesCard,
} from '@/components/account/ActivityCards';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/dashboard';
import { EmptyState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toastContext';
import { api } from '@/lib/api';
import { PACK_STATUS_BADGE, useUserDashboard } from '@/lib/categoryPacks';
import { goToCheckout } from '@/lib/ownerPlans';
import { useMySubscription } from '@/lib/subscriptions';
import { cn } from '@/lib/utils';

const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function PackCard({ pack }) {
  const navigate = useNavigate();
  const toast = useToast();
  const buyAgain = useMutation({
    mutationFn: () =>
      api('/user/subscriptions/subscribe', { method: 'POST', body: { plan: pack.categorySlug } }),
    onSuccess: (res) => goToCheckout(res.gatewayUrl, navigate),
    onError: (err) => toast(err.message, { variant: 'error' }),
  });
  const pct = (pack.usedUnlocks / pack.unlockLimit) * 100;
  const done = pack.status !== 'active';

  return (
    <article
      className={cn(
        'grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-soft',
        done && 'bg-muted/30',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Badge variant="visit">{pack.categoryLabel}</Badge>
        <Badge variant={PACK_STATUS_BADGE[pack.status]}>{PACK_STATUS_LABELS[pack.status]}</Badge>
      </div>
      <h3 className="font-semibold">{pack.name}</h3>
      <div className="grid gap-1.5">
        <div className="flex items-baseline justify-between text-sm">
          <span>
            <strong className="text-lg">{pack.usedUnlocks}</strong> / {pack.unlockLimit} unlocked
          </span>
          <span
            className={cn(
              'font-medium',
              pack.remainingUnlocks ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {pack.remainingUnlocks} remaining
          </span>
        </div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={`${pack.categoryLabel} unlocks used`}
          aria-valuemin={0}
          aria-valuemax={pack.unlockLimit}
          aria-valuenow={pack.usedUnlocks}
        >
          <div
            className={cn('h-full rounded-full', done ? 'bg-muted-foreground/50' : 'bg-primary')}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CalendarClock className="size-3.5" aria-hidden />
        {pack.status === 'expired' ? 'Expired' : 'Valid until'} {fmtDate(pack.expiresAt)} · only for{' '}
        {pack.categoryLabel}
      </p>
      {(pack.remainingUnlocks === 0 || pack.status === 'expired') && (
        <Button
          size="sm"
          variant={pack.status === 'exhausted' ? 'default' : 'outline'}
          disabled={buyAgain.isPending}
          onClick={() => buyAgain.mutate()}
        >
          {buyAgain.isPending ? <Spinner /> : <RefreshCw aria-hidden />}
          {pack.status === 'exhausted' ? 'Limit reached — Renew / Buy again' : 'Buy again'}
        </Button>
      )}
    </article>
  );
}

const SOURCE = {
  pack: { label: 'Free via plan', variant: 'free' },
  single: { label: 'Single pay', variant: 'secondary' },
  credit: { label: 'Credit', variant: 'verified' },
  free: { label: 'Free type', variant: 'outline' },
};

export default function SeekerDashboardPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const payment = params.get('payment');
  const { data, isLoading, error } = useUserDashboard();
  // Old credit plans: shown only to people who still have credit or credit history.
  const credit = useMySubscription();
  const hasCredit = Boolean(credit.data?.subscription || credit.data?.history?.length);

  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;

  const order = { active: 0, exhausted: 1, expired: 2 };
  const packs = [...data.packs].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <div className="grid gap-6 sm:gap-8">
      <PageHeader
        title={`Hi ${user?.name?.split(' ')[0] ?? 'there'}`}
        description="Your unlock packs and the properties you have unlocked."
        actions={
          <Button asChild>
            <Link to="/subscriptions">
              <Package aria-hidden /> Get a pack
            </Link>
          </Button>
        }
      />

      {payment === 'success' && (
        <Alert variant="success">Payment confirmed. Your pack is ready to use.</Alert>
      )}
      {payment === 'failed' && (
        <Alert variant="destructive">The payment failed. No pack was added.</Alert>
      )}
      {payment === 'cancelled' && <Alert>The payment was cancelled.</Alert>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Active plans" value={data.stats.activePlans} icon={Layers} />
        <StatCard
          label="Unlocked properties"
          value={data.stats.unlockedProperties}
          icon={Unlock}
          tone="success"
        />
        <StatCard
          label="Remaining unlocks"
          value={data.stats.remainingUnlocks}
          icon={KeyRound}
          tone="info"
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <section aria-labelledby="packs-title" className="grid gap-3">
        <h2 id="packs-title" className="text-lg font-semibold">
          My category subscriptions
        </h2>
        {packs.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No packs yet"
            action={
              <Button asChild>
                <Link to="/subscriptions">See packs</Link>
              </Button>
            }
          >
            A pack gives you several free unlocks for one property type, like 5 flats for 30 days.
          </EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {packs.map((p) => (
              <PackCard key={p.id} pack={p} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="unlocks-title" className="grid gap-3">
        <h2 id="unlocks-title" className="text-lg font-semibold">
          Unlocked properties
        </h2>
        {data.unlocks.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nothing unlocked yet"
            action={
              <Button asChild variant="outline">
                <Link to="/listings">Browse properties</Link>
              </Button>
            }
          >
            When you unlock a property, its contact details stay here for good.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Property</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 font-medium">Unlocked by</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {data.unlocks.map((u) => (
                  <tr key={u.id} className="border-t">
                    <td className="max-w-64 px-4 py-2.5">
                      <span className="flex items-center gap-3">
                        {u.cover ? (
                          <img
                            src={u.cover}
                            alt=""
                            className="size-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="size-10 shrink-0 rounded-lg bg-muted" />
                        )}
                        <span className="truncate font-medium">{u.title}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{u.categoryLabel ?? '—'}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant={(SOURCE[u.source] ?? SOURCE.single).variant}>
                        {(SOURCE[u.source] ?? SOURCE.single).label}
                        {u.source === 'single' && u.paidBdt ? ` · ৳${u.paidBdt}` : ''}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      {fmtDate(u.unlockedAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/listings/${u.listingId}`}>View contact</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="activity-title" className="grid gap-4">
        <h2 id="activity-title" className="text-lg font-semibold">
          Saved, visits and payments
        </h2>
        <div id="saved" className="min-w-0 scroll-mt-24">
          <SavedPropertiesCard />
        </div>
        <div id="visits" className="min-w-0 scroll-mt-24">
          <MyVisitsCard />
        </div>
        <div id="payments" className="min-w-0 scroll-mt-24">
          <PaymentHistoryCard />
        </div>
      </section>

      {hasCredit && (
        <div id="wallet" className="scroll-mt-24">
          <CreditWallet />
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Profile, contact numbers and password are in{' '}
        <Link to="/account" className="font-medium text-primary hover:underline">
          My account
        </Link>
        .
      </p>
    </div>
  );
}
