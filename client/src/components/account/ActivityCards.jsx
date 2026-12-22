import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, CalendarCheck, CreditCard, Home, Search } from 'lucide-react';
import { VISIT_STATUS_LABELS, VISIT_TIME_SLOT_LABELS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback';
import { api } from '@/lib/api';
import { AVAILABILITY_BADGE, availabilityLabel, formatRent, placeName } from '@/lib/listings';
import { formatDate, formatPrice } from '@/lib/formatters';
import { msg, pickLabel } from '@/i18n';

/*
 * A seeker's activity: saved properties, visit requests and payments. Shown on the seeker
 * dashboard (/dashboard), not in My Account, so each lives in one place.
 */

export function MyVisitsCard() {
  const queryClient = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ['my-visits'],
    queryFn: () => api('/visits/my'),
    select: (d) => d.items,
  });

  const cancel = useMutation({
    mutationFn: (id) => api(`/visits/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-visits'] }),
  });

  const badgeFor = {
    pending: 'visit',
    approved: 'free',
    declined: 'danger',
    cancelled: 'outline',
    completed: 'secondary',
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{msg('Visit requests')}</CardTitle>
        <CardDescription>
          {msg('Free property viewing requests you have sent to owners.')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <LoadingState className="justify-start py-2" />}
        {!isLoading && data.length === 0 && (
          <p className="text-sm text-muted-foreground">{msg('You have no visit requests yet.')}</p>
        )}
        {data.length > 0 && (
          <ul className="grid gap-3">
            {data.map((v) => (
              <li
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
              >
                <div className="min-w-0">
                  {v.listing ? (
                    <Link
                      to={`/listings/${v.listing.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {v.listing.title}
                    </Link>
                  ) : (
                    <span className="font-medium">{msg('Listing unavailable')}</span>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {v.preferredDate} ·{' '}
                    {pickLabel(VISIT_TIME_SLOT_LABELS[v.timeSlot]) ?? v.timeSlot}
                  </p>
                  {v.ownerResponse && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {msg('Owner: {ownerResponse}', { ownerResponse: v.ownerResponse })}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={badgeFor[v.status]}>
                    {pickLabel(VISIT_STATUS_LABELS[v.status]) ?? v.status}
                  </Badge>
                  {(v.status === 'pending' || v.status === 'approved') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={cancel.isPending}
                      onClick={() => cancel.mutate(v.id)}
                    >
                      {msg('Cancel')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function SavedPropertiesCard() {
  const queryClient = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ['my-bookmarks'],
    queryFn: () => api('/bookmarks'),
    select: (d) => d.items,
  });

  const remove = useMutation({
    mutationFn: (listingId) => api(`/bookmarks/${listingId}`, { method: 'DELETE' }),
    onSuccess: (_res, listingId) => {
      queryClient.invalidateQueries({ queryKey: ['my-bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['listing', listingId] });
    },
  });

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{msg('Saved properties')}</CardTitle>
        <CardDescription>{msg('Listings you have bookmarked to compare later.')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <LoadingState className="justify-start py-2" />}
        {!isLoading && data.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {msg('You have not saved any properties yet.')}
          </p>
        )}
        {data.length > 0 && (
          <ul className="grid gap-3">
            {data.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    to={`/listings/${b.listingId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {b.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {formatRent(b.rent)}
                    {b.location?.length ? ` · ${placeName(b.location)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {b.availability && (
                    <Badge variant={AVAILABILITY_BADGE[b.availability]}>
                      {availabilityLabel(b.availability)}
                    </Badge>
                  )}
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/listings/${b.listingId}`}>{msg('View')}</Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(b.listingId)}
                  >
                    {msg('Remove')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function PaymentHistoryCard() {
  const { data = [], isLoading } = useQuery({
    queryKey: ['my-payments'],
    queryFn: () => api('/payments/my'),
    select: (d) => d.items,
  });

  const statusBadge = {
    paid: 'free',
    pending: 'locked',
    failed: 'danger',
    cancelled: 'outline',
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{msg('Payment history')}</CardTitle>
        <CardDescription>{msg('Recent unlock payments and their current status.')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <LoadingState className="justify-start py-2" />}
        {!isLoading && data.length === 0 && (
          <p className="text-sm text-muted-foreground">{msg('No payments yet.')}</p>
        )}
        {data.length > 0 && (
          <ul className="grid gap-3">
            {data.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
              >
                <div className="min-w-0">
                  {p.kind === 'subscription' ? (
                    <Link to="/pricing" className="font-medium text-primary hover:underline">
                      {p.planSlug
                        ? `${p.planSlug[0].toUpperCase()}${p.planSlug.slice(1)} plan`
                        : msg('Plan')}
                    </Link>
                  ) : (
                    <Link
                      to={`/listings/${p.listingId}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {msg('Listing unlock')}
                    </Link>
                  )}
                  <p className="font-mono text-xs text-muted-foreground">
                    {p.tranId} · {formatDate(p.paidAt || p.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{formatPrice(p.amountBdt)}</span>
                  <Badge variant={statusBadge[p.status] ?? 'outline'}>{p.status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
