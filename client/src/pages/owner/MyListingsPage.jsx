import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Rocket } from 'lucide-react';
import { FeatureListingDialog } from '@/components/ownerPlans/FeatureListingDialog';
import { AVAILABILITY_VALUES } from '@pp/shared';
import { ListingCard, ListingGrid } from '@/components/listings/ListingCard';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useMyOwnerPlan } from '@/lib/ownerPlans';
import { MISSING_LABELS, STATUS_BADGE, availabilityLabel, statusLabel } from '@/lib/listings';
import { LoadingState } from '@/components/ui/feedback';

function OwnerActions({ listing, onError, onBoost }) {
  const queryClient = useQueryClient();
  const act = useMutation({
    mutationFn: ({ path, method = 'POST', body }) =>
      api(`/owner/listings/${listing.id}${path}`, { method, body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-listings'] });
      queryClient.invalidateQueries({ queryKey: ['my-owner-plan'] });
    },
    onError: (err) => onError(err),
  });
  const { status } = listing;

  return (
    <div className="grid gap-2 border-t p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_BADGE[status]}>
          {status === 'archived' && listing.hiddenReason === 'plan_limit'
            ? 'Unpublished (plan limit)'
            : statusLabel(status)}
        </Badge>
        {listing.featuredUntil && (
          <Badge variant="verified">
            <Rocket aria-hidden /> Featured until{' '}
            {new Date(listing.featuredUntil).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
            })}
          </Badge>
        )}
        {status === 'draft' && listing.missing.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {listing.missing.length} step{listing.missing.length > 1 ? 's' : ''} left
          </span>
        )}
      </div>
      {status === 'rejected' && listing.rejectionReason && (
        <p className="text-sm text-destructive">Admin: {listing.rejectionReason}</p>
      )}
      {status === 'draft' && listing.missing.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Still needed: {listing.missing.map((m) => MISSING_LABELS[m]).join(', ')}
        </p>
      )}
      {status === 'published' && (
        <div className="grid gap-1">
          <label htmlFor={`av-${listing.id}`} className="text-xs text-muted-foreground">
            Is it still available?
          </label>
          <NativeSelect
            id={`av-${listing.id}`}
            className="h-9"
            value={listing.availability}
            disabled={act.isPending}
            onChange={(e) =>
              act.mutate({
                path: '/availability',
                method: 'PATCH',
                body: { availability: e.target.value },
              })
            }
          >
            {AVAILABILITY_VALUES.map((a) => (
              <option key={a} value={a}>
                {availabilityLabel(a)}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {status !== 'archived' && (
          <Button asChild size="sm" variant={status === 'published' ? 'outline' : 'default'}>
            <Link to={`/owner/listings/${listing.id}/edit`}>
              {status === 'draft' || status === 'rejected' ? 'Continue' : 'Edit'}
            </Link>
          </Button>
        )}
        {status === 'published' && listing.availability !== 'rented' && (
          <Button size="sm" variant="outline" onClick={() => onBoost(listing)}>
            <Rocket aria-hidden /> Boost
          </Button>
        )}
        {['published', 'pending', 'rejected'].includes(status) && (
          <Button
            size="sm"
            variant="ghost"
            disabled={act.isPending}
            onClick={() => act.mutate({ path: '/archive' })}
          >
            Hide
          </Button>
        )}
        {status === 'archived' && (
          <Button
            size="sm"
            disabled={act.isPending}
            onClick={() => act.mutate({ path: '/restore' })}
          >
            Show again
          </Button>
        )}
        {status === 'draft' && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            disabled={act.isPending}
            onClick={() => {
              if (window.confirm('Delete this draft and its photos? This cannot be undone.')) {
                act.mutate({ path: '', method: 'DELETE' });
              }
            }}
          >
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}

export default function MyListingsPage() {
  const [error, setError] = useState(null);
  const [boosting, setBoosting] = useState(null);
  const [params] = useSearchParams();
  const payment = params.get('payment');
  const { data: plan } = useMyOwnerPlan();
  const { data, isLoading } = useQuery({
    queryKey: ['my-listings'],
    queryFn: () => api('/owner/listings'),
    select: (d) => d.items,
  });

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">My listings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            New and edited listings are checked by an admin before they go live.
          </p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link to="/owner/listings/new">
            <Plus /> New listing
          </Link>
        </Button>
      </div>
      {plan && (
        <Link
          to="/owner/subscription"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-4 py-3 text-sm shadow-soft transition-colors hover:border-primary/40"
        >
          <span>
            <strong>{plan.plan.name}</strong> plan · {plan.usage.activeListings} /{' '}
            {plan.usage.activeListingLimit} active listings · {plan.plan.maxImagesPerListing} photos
            each
            {plan.usage.hiddenByPlan > 0 &&
              ` · ${plan.usage.hiddenByPlan} unpublished by plan limit`}
          </span>
          <span className="font-medium text-primary">Manage plan →</span>
        </Link>
      )}
      {payment === 'success' && (
        <Alert variant="success">Payment confirmed. Your listing is now featured.</Alert>
      )}
      {payment === 'failed' && <Alert variant="destructive">The boost payment failed.</Alert>}
      {error && (
        <Alert variant="destructive">
          {error.message}
          {error.code === 'PLAN_LIMIT_REACHED' && (
            <>
              {' '}
              <Link to="/owner/subscription" className="font-medium underline">
                See plans
              </Link>
            </>
          )}
        </Alert>
      )}
      {isLoading && <LoadingState />}
      {data?.length === 0 && (
        <div className="rounded-2xl border border-dashed bg-card/60 p-8 text-center">
          <p className="font-medium">No listings yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add your first property. It takes about five minutes.
          </p>
        </div>
      )}
      {data?.length > 0 && (
        <ListingGrid>
          {data.map((l) => (
            <ListingCard
              key={l.id}
              listing={l}
              to={l.status === 'published' ? `/listings/${l.id}` : `/owner/listings/${l.id}/edit`}
            >
              <OwnerActions listing={l} onError={setError} onBoost={setBoosting} />
            </ListingCard>
          ))}
        </ListingGrid>
      )}
      <FeatureListingDialog listing={boosting} onClose={() => setBoosting(null)} />
    </div>
  );
}
