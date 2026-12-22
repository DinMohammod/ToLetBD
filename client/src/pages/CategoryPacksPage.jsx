import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { Check, Info, Package, ShieldAlert } from 'lucide-react';
import { useAuth, useRole } from '@/auth/context';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { NativeSelect } from '@/components/ui/select';
import { api } from '@/lib/api';
import { t } from '@/lib/catalog';
import { usePackPlans, useUserDashboard, packTypeLabel, packName } from '@/lib/categoryPacks';
import { goToCheckout } from '@/lib/ownerPlans';
import { cn } from '@/lib/utils';
import { formatBdt } from '@/lib/formatters';
import { msg } from '@/i18n';

function PackCard({ pack, owned, onBuy, busy, disabled }) {
  return (
    <article className="grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-soft transition-shadow hover:shadow-lift">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Badge variant="visit">{packTypeLabel(pack)}</Badge>
        {owned > 0 && <Badge variant="free">{msg('{owned} left in your pack', { owned })}</Badge>}
      </div>
      <h3 className="text-lg font-semibold">{packName(pack)}</h3>
      <p className="flex items-baseline gap-1">
        <span className="text-3xl font-bold tracking-tight">{formatBdt(pack.priceBdt)}</span>
        <span className="text-sm text-muted-foreground">
          {msg('/ {validityDays} days', { validityDays: pack.validityDays })}
        </span>
      </p>
      <ul className="grid gap-1.5 text-sm">
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>
            <strong>{pack.unlockLimit}</strong> {msg('free unlocks')}
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          {pack.savingBdt > 0
            ? msg('Save {bdt} vs {unlockLimit} single unlocks ({bdt2} each)', {
                bdt: formatBdt(pack.savingBdt),
                unlockLimit: pack.unlockLimit,
                bdt2: formatBdt(pack.singleUnlockBdt),
              })
            : msg('Single unlock is {bdt}', { bdt: formatBdt(pack.singleUnlockBdt) })}
        </li>
      </ul>
      <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2 text-xs font-medium">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {msg('Valid ONLY for {categoryLabel} listings', { categoryLabel: packTypeLabel(pack) })}
      </p>
      <Button disabled={busy || disabled} onClick={() => onBuy(pack)}>
        {busy && <Spinner />}{' '}
        {msg('Buy {categoryLabel} pack', { categoryLabel: packTypeLabel(pack) })}
      </Button>
    </article>
  );
}

export default function CategoryPacksPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  // Packs are for seekers only: admins and owners see the page but can't buy.
  const { isAdmin, isOwner } = useRole();
  const cantBuy = isAdmin || isOwner;
  const { data, isLoading, error } = usePackPlans();
  const mine = useUserDashboard(isAuthenticated && !cantBuy);
  const [filter, setFilter] = useState('all');
  const [buyError, setBuyError] = useState('');

  const buy = useMutation({
    mutationFn: (pack) =>
      api('/user/subscriptions/subscribe', { method: 'POST', body: { plan: pack.categorySlug } }),
    onSuccess: (res) => goToCheckout(res.gatewayUrl, navigate),
    onError: (err) => setBuyError(err.message),
  });
  const onBuy = (pack) => {
    setBuyError('');
    if (!isAuthenticated) {
      navigate('/login', { state: { from: '/subscriptions' } });
      return;
    }
    buy.mutate(pack);
  };

  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;

  // Unlocks left per type across the user's active packs.
  const left = {};
  for (const p of mine.data?.packs ?? []) {
    if (p.status === 'active')
      left[p.categorySlug] = (left[p.categorySlug] ?? 0) + p.remainingUnlocks;
  }
  const allPacks = data.groups.flatMap((g) => g.packs);
  const groups = data.groups
    .map((g) => ({
      ...g,
      packs: g.packs.filter(
        (p) => filter === 'all' || filter === g.key || filter === p.categorySlug,
      ),
    }))
    .filter((g) => g.packs.length);

  return (
    <div className="grid gap-6 sm:gap-8">
      <PageHeader
        title={msg('Unlock packs')}
        description={msg(
          'Pay once per property, or buy a pack for the type you are looking for: several free unlocks, valid 30 days.',
        )}
      />
      {isAdmin && <Alert>{msg('Admin accounts don’t buy packs. This is what seekers see.')}</Alert>}
      {isOwner && !isAdmin && (
        <Alert>
          {msg('Packs are for people looking for a property. As an owner, see your')}
          <Link to="/owner/subscription" className="font-medium underline">
            {msg('owner plan')}
          </Link>
          {msg('instead.')}
        </Alert>
      )}
      {buyError && <Alert variant="destructive">{buyError}</Alert>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label={msg('Category')}
          className="-mx-1 flex gap-1 overflow-x-auto px-1"
        >
          {[{ key: 'all', name: { en: msg('All') } }, ...data.groups].map((g) => (
            <button
              key={g.key}
              type="button"
              role="tab"
              aria-selected={filter === g.key}
              onClick={() => setFilter(g.key)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                filter === g.key
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {t(g.name)}
            </button>
          ))}
        </div>
        <NativeSelect
          aria-label={msg('Property type')}
          className="sm:w-56"
          value={allPacks.some((p) => p.categorySlug === filter) ? filter : ''}
          onChange={(e) => setFilter(e.target.value || 'all')}
        >
          <option value="">{msg('Any property type')}</option>
          {allPacks.map((p) => (
            <option key={p.categorySlug} value={p.categorySlug}>
              {packTypeLabel(p)}
            </option>
          ))}
        </NativeSelect>
      </div>

      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`g-${g.key}`} className="grid gap-3">
          <h2 id={`g-${g.key}`} className="flex items-center gap-2 text-lg font-semibold">
            <Package className="size-5 text-primary" aria-hidden /> {t(g.name)}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {g.packs.map((p) => (
              <PackCard
                key={p.categorySlug}
                pack={p}
                owned={left[p.categorySlug] ?? 0}
                busy={buy.isPending && buy.variables?.categorySlug === p.categorySlug}
                disabled={cantBuy}
                onBuy={onBuy}
              />
            ))}
          </div>
        </section>
      ))}

      <section
        aria-labelledby="rules-title"
        className="grid gap-3 rounded-2xl border border-warning/40 bg-warning/5 p-5 sm:p-6"
      >
        <h2 id="rules-title" className="flex items-center gap-2 font-semibold">
          <Info className="size-4" aria-hidden /> {msg('How packs work')}
        </h2>
        <ul className="grid gap-2 text-sm">
          {data.rules.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {msg(r)}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          {msg('These packs are for people looking for a property. Owner plans are separate.')}
        </p>
      </section>
    </div>
  );
}
