import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { LISTING_STATUS_VALUES } from '@pp/shared';
import { ListingCard, ListingGrid } from '@/components/listings/ListingCard';
import { UserRound, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { STATUS_BADGE, statusLabel } from '@/lib/listings';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { ListingTypeChips } from '@/components/admin/ListingTypeChips';
import { formatDateTime } from '@/lib/formatters';
import { msg } from '@/i18n';

const FILTERS = ['pending', ...LISTING_STATUS_VALUES.filter((s) => s !== 'pending'), 'all'];
const filterLabel = (s) => (s === 'all' ? msg('All') : statusLabel(s));

export default function AdminListingsPage() {
  const [params, setParams] = useSearchParams();
  const status = FILTERS.includes(params.get('status')) ? params.get('status') : 'pending';
  // ?owner=<id> shows one owner's listings (linked from the Users page).
  const ownerId = /^[a-f0-9]{24}$/.test(params.get('owner') ?? '') ? params.get('owner') : null;
  const query = new URLSearchParams({ limit: '50' });
  if (status !== 'all') query.set('status', status);
  if (ownerId) query.set('ownerId', ownerId);
  const { data, isLoading } = useQuery({
    queryKey: ['admin-listings', status, ownerId],
    queryFn: () => api(`/admin/listings?${query}`),
  });
  const setStatus = (s) => setParams(ownerId ? { status: s, owner: ownerId } : { status: s });

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Listings')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg('Check each new or edited listing before it goes live. Oldest first.')}
        </p>
      </div>
      {ownerId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-accent/50 p-4 text-sm">
          <div className="flex min-w-0 items-center gap-3">
            <UserRound className="size-5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium">
                {msg('Listings by')} {data?.owner?.name ?? msg('this owner')}
                {data &&
                  ` · ${data.total} ${status === 'all' ? msg('in total') : statusLabel(status).toLowerCase()}`}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[data?.owner?.phone, data?.owner?.email].filter(Boolean).join(' · ')}
              </p>
              {data?.owner?.listings && (
                <ListingTypeChips listings={data.owner.listings} className="mt-2" />
              )}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setParams({ status })}>
            <X aria-hidden /> {msg('Show all owners')}
          </Button>
        </div>
      )}
      <div
        className="-mx-1 flex gap-1 overflow-x-auto px-1"
        role="tablist"
        aria-label={msg('Status')}
      >
        {FILTERS.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={s === status}
            onClick={() => setStatus(s)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
              s === status
                ? 'border-primary bg-primary text-primary-foreground'
                : 'hover:bg-accent',
            )}
          >
            {filterLabel(s)}
            {s === status && data && ` (${data.total})`}
          </button>
        ))}
      </div>
      {isLoading && <LoadingState />}
      {data?.items.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-8 text-center text-sm text-muted-foreground">
          {msg('Nothing here.')}
        </p>
      )}
      {data?.items.length > 0 && (
        <ListingGrid>
          {data.items.map((l) => (
            <ListingCard key={l.id} listing={l} to={`/admin/listings/${l.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-xs text-muted-foreground">
                <span className="grid min-w-0">
                  <span className="truncate font-medium text-foreground">
                    {msg('By {name}', { name: l.owner.name })}
                  </span>
                  <span className="truncate">
                    {[l.owner.phone, l.owner.email].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {l.submittedAt && status === 'pending' ? (
                  <span>{msg('Sent {dateTime}', { dateTime: formatDateTime(l.submittedAt) })}</span>
                ) : (
                  <Badge variant={STATUS_BADGE[l.status]}>{statusLabel(l.status)}</Badge>
                )}
              </div>
            </ListingCard>
          ))}
        </ListingGrid>
      )}
    </div>
  );
}
