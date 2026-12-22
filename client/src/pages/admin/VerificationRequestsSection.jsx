import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip } from 'lucide-react';
import {
  COMPLAINT_REASON_LABELS,
  COMPLAINT_REASON_VALUES,
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_VALUES,
  VERIFICATION_LEVEL_LABELS,
  VERIFICATION_TARGET,
} from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

const VERIF_BADGE = {
  pending: 'locked',
  approved: 'verified',
  rejected: 'danger',
};

const COMPLAINT_BADGE = {
  open: 'danger',
  investigating: 'locked',
  resolved: 'free',
  dismissed: 'outline',
};

function VerificationRow({ item, onFeedback }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [rowError, setRowError] = useState('');

  const review = useMutation({
    mutationFn: ({ action, reviewNote }) =>
      api(`/admin/trust/verifications/${item.id}/review`, {
        method: 'POST',
        body: { action, note: reviewNote },
      }),
    onSuccess: (_res, { action }) => {
      setRejecting(false);
      setNote('');
      setRowError('');
      queryClient.invalidateQueries({ queryKey: ['admin-verifications'] });
      // The overview's Pending verifications card counts these requests too.
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      onFeedback({
        ok: true,
        text: action === 'approve' ? msg('Verification approved.') : msg('Verification rejected.'),
      });
    },
    onError: (err) => setRowError(err.details?.[0]?.message || err.message),
  });

  return (
    <li className="grid gap-3 rounded-2xl border bg-card shadow-soft p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {item.targetType === VERIFICATION_TARGET.OWNER
              ? msg('Owner: {value}', { value: item.owner?.name ?? 'Owner' })
              : item.listing?.title || msg('Listing')}
          </p>
          <p className="text-xs text-muted-foreground">
            {item.owner?.name ?? msg('Owner')}{' '}
            {msg('· Requested: {value}', {
              value: msg(VERIFICATION_LEVEL_LABELS[item.requestedLevel]),
            })}
            {item.listing && (
              <>
                {' · '}
                <Link
                  to={`/admin/listings/${item.listing.id}`}
                  className="text-primary hover:underline"
                >
                  {msg('Review listing')}
                </Link>
              </>
            )}
          </p>
        </div>
        <Badge variant={VERIF_BADGE[item.status]}>{item.status}</Badge>
      </div>

      <p className="rounded-lg border bg-muted/30 p-2.5">{item.note}</p>
      {item.reviewNote && (
        <p className="text-xs text-muted-foreground">
          {msg('Admin note: {reviewNote}', { reviewNote: item.reviewNote })}
        </p>
      )}
      {rowError && <Alert variant="destructive">{rowError}</Alert>}

      {item.status === 'pending' && !rejecting && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={review.isPending}
            onClick={() => review.mutate({ action: 'approve', reviewNote: '' })}
          >
            {msg('Approve')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={review.isPending}
            onClick={() => setRejecting(true)}
          >
            {msg('Reject')}
          </Button>
        </div>
      )}

      {item.status === 'pending' && rejecting && (
        <form
          className="grid gap-2 rounded-lg border bg-muted/30 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setRowError('');
            review.mutate({ action: 'reject', reviewNote: note });
          }}
        >
          <Textarea
            rows={2}
            maxLength={500}
            placeholder={msg('Reason for rejecting this request (at least 5 characters)')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={review.isPending || note.trim().length < 5}>
              {msg('Confirm reject')}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => {
                setRejecting(false);
                setNote('');
                setRowError('');
              }}
            >
              {msg('Cancel')}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

/**
 * Older, note-based badge requests (for example a site visit for one listing). Shown on the
 * Verifications page under the document reviews. Complaints moved to /admin/complaints.
 */
export function VerificationRequestsSection() {
  const [feedback, setFeedback] = useState(null);
  const verifications = useQuery({
    queryKey: ['admin-verifications'],
    queryFn: () => api('/admin/trust/verifications'),
    select: (d) => d.items,
  });

  const pendingCount = verifications.data?.filter((v) => v.status === 'pending').length ?? 0;

  return (
    <section className="grid gap-3 border-t pt-6">
      <div>
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          {msg('Other verification requests')}
          {pendingCount > 0 && (
            <Badge variant={VERIF_BADGE.pending}>
              {msg('{pendingCount} pending', { pendingCount })}
            </Badge>
          )}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg('Note-based requests from owners, such as a site visit for one listing.')}
        </p>
      </div>
      {feedback && <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>}
      {verifications.error && <Alert variant="destructive">{verifications.error.message}</Alert>}
      {verifications.isLoading && <LoadingState className="justify-start py-4" />}
      {!verifications.isLoading && !verifications.error && verifications.data?.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
          {msg('No verification requests yet.')}
        </p>
      )}
      {verifications.data?.length > 0 && (
        <ul className="grid gap-3">
          {verifications.data.map((v) => (
            <VerificationRow key={v.id} item={v} onFeedback={setFeedback} />
          ))}
        </ul>
      )}
    </section>
  );
}
