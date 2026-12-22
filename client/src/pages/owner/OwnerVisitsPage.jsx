import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { VISIT_STATUS_LABELS, VISIT_STATUS_VALUES, VISIT_TIME_SLOT_LABELS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { placeName } from '@/lib/listings';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/ui/feedback';
import { msg, pickLabel } from '@/i18n';

const STATUS_BADGE = {
  pending: 'visit',
  approved: 'free',
  declined: 'danger',
  cancelled: 'outline',
  completed: 'secondary',
};

const FILTERS = ['all', 'pending', ...VISIT_STATUS_VALUES.filter((s) => s !== 'pending')];

function VisitCard({ visit, onFeedback }) {
  const queryClient = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [rowError, setRowError] = useState('');

  const respond = useMutation({
    mutationFn: ({ action, responseNote = '' }) =>
      api(`/owner/visits/${visit.id}/respond`, {
        method: 'POST',
        body: { action, responseNote },
      }),
    onSuccess: (_res, { action }) => {
      setDeclining(false);
      setReason('');
      setRowError('');
      queryClient.invalidateQueries({ queryKey: ['owner-visits'] });
      onFeedback({
        ok: true,
        text:
          action === 'approve'
            ? msg('Visit request approved.')
            : action === 'decline'
              ? msg('Visit request declined.')
              : msg('Visit marked as completed.'),
      });
    },
    onError: (err) => setRowError(err.details?.[0]?.message || err.message),
  });

  return (
    <li className="grid gap-3 rounded-2xl border bg-card shadow-soft p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {visit.listing ? (
            <Link
              to={`/listings/${visit.listing.id}`}
              className="font-semibold text-primary hover:underline"
            >
              {visit.listing.title}
            </Link>
          ) : (
            <span className="font-semibold">{msg('Listing unavailable')}</span>
          )}
          {visit.listing?.location?.length > 0 && (
            <p className="text-xs text-muted-foreground">{placeName(visit.listing.location)}</p>
          )}
        </div>
        <Badge variant={STATUS_BADGE[visit.status]}>
          {pickLabel(VISIT_STATUS_LABELS[visit.status]) ?? visit.status}
        </Badge>
      </div>

      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">{msg('Renter')}</dt>
          <dd className="font-medium">{visit.renter?.name ?? msg('Renter')}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{msg('Preferred date')}</dt>
          <dd className="font-medium">{visit.preferredDate}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{msg('Time slot')}</dt>
          <dd className="font-medium">
            {pickLabel(VISIT_TIME_SLOT_LABELS[visit.timeSlot]) ?? visit.timeSlot}
          </dd>
        </div>
      </dl>

      {visit.note && (
        <p className="rounded-lg border bg-muted/30 p-2.5 text-sm">
          <span className="text-xs font-medium text-muted-foreground">{msg('Renter note:')} </span>
          {visit.note}
        </p>
      )}
      {visit.ownerResponse && (
        <p className="text-xs text-muted-foreground">
          {msg('Your response: {ownerResponse}', { ownerResponse: visit.ownerResponse })}
        </p>
      )}
      {rowError && <Alert variant="destructive">{rowError}</Alert>}

      {visit.status === 'pending' && !declining && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={respond.isPending}
            onClick={() => respond.mutate({ action: 'approve' })}
          >
            {msg('Approve')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={respond.isPending}
            onClick={() => setDeclining(true)}
          >
            {msg('Decline')}
          </Button>
        </div>
      )}

      {visit.status === 'pending' && declining && (
        <form
          className="grid gap-2 rounded-lg border bg-muted/30 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setRowError('');
            respond.mutate({ action: 'decline', responseNote: reason });
          }}
        >
          <Textarea
            rows={2}
            maxLength={300}
            placeholder={msg(
              "Let the renter know why this time doesn't work (no phone numbers or links)",
            )}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              type="submit"
              disabled={respond.isPending || reason.trim().length < 3}
            >
              {msg('Send decline')}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => {
                setDeclining(false);
                setReason('');
                setRowError('');
              }}
            >
              {msg('Cancel')}
            </Button>
          </div>
        </form>
      )}

      {visit.status === 'approved' && (
        <div>
          <Button
            size="sm"
            variant="outline"
            disabled={respond.isPending}
            onClick={() => respond.mutate({ action: 'complete' })}
          >
            {msg('Mark completed')}
          </Button>
        </div>
      )}
    </li>
  );
}

export default function OwnerVisitsPage() {
  const [status, setStatus] = useState('pending');
  const [feedback, setFeedback] = useState(null);
  const {
    data = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['owner-visits', status],
    queryFn: () => api(`/owner/visits${status === 'all' ? '' : `?status=${status}`}`),
    select: (d) => d.items,
  });

  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Visit requests')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Free visit requests from renters. Phone numbers are never shared until a listing is unlocked.',
          )}
        </p>
      </div>

      <div
        className="-mx-1 flex gap-1 overflow-x-auto px-1"
        role="tablist"
        aria-label={msg('Status')}
      >
        {FILTERS.map((s) => (
          <button
            key={s}
            type="button"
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
            {s === 'all' ? msg('All') : (pickLabel(VISIT_STATUS_LABELS[s]) ?? s)}
          </button>
        ))}
      </div>

      {feedback && <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>}
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}
      {!isLoading && !error && data.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-8 text-center text-sm text-muted-foreground">
          {msg('No visit requests here.')}
        </p>
      )}
      {data.length > 0 && (
        <ul className="grid gap-3">
          {data.map((v) => (
            <VisitCard key={v.id} visit={v} onFeedback={setFeedback} />
          ))}
        </ul>
      )}
    </div>
  );
}
