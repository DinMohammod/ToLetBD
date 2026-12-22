import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Building2, ChevronLeft, ChevronRight, Home, Search, SearchX, Users } from 'lucide-react';
import { ListingTypeChips } from '@/components/admin/ListingTypeChips';
import { TierBadge } from '@/components/trust/TrustBadges';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/dashboard';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { msg } from '@/i18n';

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const ROW_GRID = 'md:grid-cols-[minmax(0,1.3fr)_6rem_minmax(0,2fr)_auto] md:items-center md:gap-4';

/** Admin view: every owner and agent, with how many flats, shops and other properties they list. */
export default function AdminOwnersPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  useEffect(() => setPage(1), [q]);

  const params = new URLSearchParams({ page: String(page), limit: '25' });
  if (q) params.set('search', q);
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['admin-owners', params.toString()],
    queryFn: () => api(`/admin/owners?${params}`),
    placeholderData: keepPreviousData,
  });
  const s = data?.summary;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Owners & their properties')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Every property owner and agent, with how many flats, shops and other properties each one lists. Most listings first. Only admins can see this.',
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label={msg('Owners & agents')} value={s?.owners} icon={Users} loading={!s} />
        <StatCard
          label={msg('Have listings')}
          value={s?.withListings}
          icon={Building2}
          tone="success"
          loading={!s}
        />
        <StatCard
          label={msg('Listings in total')}
          value={s?.listings}
          icon={Home}
          tone="info"
          loading={!s}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {s?.byType?.length > 0 && (
        <section
          aria-labelledby="by-type"
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-soft sm:p-5"
        >
          <h2 id="by-type" className="font-semibold">
            {msg('By property type')}
            {q && <span className="font-normal">{msg('(owners matching your search)')}</span>}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {s.byType.map((t) => (
              <li
                key={t.key}
                className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 px-3 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate font-medium">{t.name}</span>
                <span className="shrink-0 text-right">
                  <span className="text-base font-bold">{t.total}</span>{' '}
                  <span className="text-xs text-muted-foreground">
                    {msg('by {owners}', { owners: t.owners })} {t.owners === 1 ? 'owner' : 'owners'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={msg('Search owners')}
          placeholder={msg('Search owner name, phone or email')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {error && <Alert variant="destructive">{error.message}</Alert>}

      <div
        className={cn('hidden px-4 text-xs font-medium text-muted-foreground md:grid', ROW_GRID)}
        aria-hidden
      >
        <span>{msg('Owner')}</span>
        <span>{msg('Listings')}</span>
        <span>{msg('By property type')}</span>
        <span className="w-32" />
      </div>

      <ul className={cn('grid gap-3 transition-opacity', isFetching && !isLoading && 'opacity-60')}>
        {isLoading &&
          [0, 1, 2].map((i) => (
            <li key={i} className="grid gap-2 rounded-2xl border bg-card p-4 shadow-soft">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
            </li>
          ))}
        {data?.items.map((o) => (
          <li
            key={o.id}
            className={cn('grid gap-3 rounded-2xl border bg-card p-4 shadow-soft', ROW_GRID)}
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <span className="truncate">{o.name}</span>
                <TierBadge tier={o.tier} />
                {o.roles.includes('agent') && <Badge variant="secondary">{msg('agent')}</Badge>}
                {o.status === 'suspended' && <Badge variant="danger">{msg('Suspended')}</Badge>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[o.phone, o.email].filter(Boolean).join(' · ') || msg('No contact')}
              </p>
            </div>
            <div className="text-sm">
              <span className="text-lg font-bold">{o.listings.total}</span>
              <span className="block text-xs text-muted-foreground">
                {msg('{live} live', { live: o.listings.live })}
              </span>
            </div>
            <ListingTypeChips listings={o.listings} ownerId={o.id} />
            <Button asChild size="sm" variant="outline" className="md:justify-self-end">
              <Link to={`/admin/listings?owner=${o.id}&status=all`}>{msg('View listings')}</Link>
            </Button>
          </li>
        ))}
      </ul>

      {data && data.items.length === 0 && (
        <EmptyState
          icon={SearchX}
          title={q ? msg('No owners match your search') : msg('No owners yet')}
        >
          {q
            ? msg('Try a different name, phone number or email.')
            : msg('Owners appear here once they sign up.')}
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
    </div>
  );
}
