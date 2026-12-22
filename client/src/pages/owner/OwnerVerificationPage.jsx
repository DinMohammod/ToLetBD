import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REQUESTABLE_VERIFICATION_LEVELS,
  VERIFICATION_LEVEL_LABELS,
  VERIFICATION_TARGET,
} from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { LoadingState } from '@/components/ui/feedback';
import { DocumentVerification } from '@/components/trust/DocumentVerification';

const STATUS_BADGE = {
  pending: 'locked',
  approved: 'verified',
  rejected: 'danger',
};

const STATUS_LABEL = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

function OtherVerificationRequests() {
  const queryClient = useQueryClient();
  const [targetType, setTargetType] = useState(VERIFICATION_TARGET.LISTING);
  const [listingId, setListingId] = useState('');
  const [requestedLevel, setRequestedLevel] = useState('ownership');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['owner-verifications'],
    queryFn: () => api('/owner/verifications'),
  });

  const { data: myListings = [] } = useQuery({
    queryKey: ['my-listings'],
    queryFn: () => api('/owner/listings'),
    select: (d) => d.items,
  });

  const submit = useMutation({
    mutationFn: () =>
      api('/owner/verifications', {
        method: 'POST',
        body: {
          targetType,
          ...(targetType === VERIFICATION_TARGET.LISTING ? { listingId } : {}),
          requestedLevel,
          note,
        },
      }),
    onSuccess: () => {
      setNote('');
      setListingId('');
      setFeedback({ ok: true, text: 'Verification request submitted for admin review.' });
      queryClient.invalidateQueries({ queryKey: ['owner-verifications'] });
    },
    onError: (err) => setFeedback({ ok: false, text: err.details?.[0]?.message || err.message }),
  });

  const items = data?.items ?? [];

  return (
    <div className="grid gap-5 sm:gap-6">
      <section className="grid gap-4 rounded-2xl border bg-card shadow-soft p-4 sm:p-5">
        <div className="grid gap-1">
          <h2 className="font-semibold">Other verification requests</h2>
          <p className="text-sm text-muted-foreground">
            For example, ask our team for a site visit to a specific listing.
          </p>
        </div>
        {feedback && (
          <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>
        )}
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setFeedback(null);
            submit.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="verif-target">What to verify</Label>
              <NativeSelect
                id="verif-target"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
              >
                <option value={VERIFICATION_TARGET.LISTING}>A listing</option>
                <option value={VERIFICATION_TARGET.OWNER}>My owner account</option>
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="verif-level">Verification level</Label>
              <NativeSelect
                id="verif-level"
                value={requestedLevel}
                onChange={(e) => setRequestedLevel(e.target.value)}
              >
                {REQUESTABLE_VERIFICATION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {VERIFICATION_LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {targetType === VERIFICATION_TARGET.LISTING && (
            <div className="grid gap-1.5">
              <Label htmlFor="verif-listing">Listing</Label>
              <NativeSelect
                id="verif-listing"
                value={listingId}
                onChange={(e) => setListingId(e.target.value)}
                required
              >
                <option value="">Select a listing</option>
                {myListings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title || 'Untitled listing'}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="verif-note">Proof details</Label>
            <Textarea
              id="verif-note"
              rows={3}
              maxLength={500}
              placeholder="Explain what proof you can provide (e.g., utility bill, deed, NID, or site visit availability)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
            />
          </div>

          <div>
            <Button
              type="submit"
              disabled={
                submit.isPending ||
                note.trim().length < 10 ||
                (targetType === VERIFICATION_TARGET.LISTING && !listingId)
              }
            >
              {submit.isPending ? 'Submitting...' : 'Submit request'}
            </Button>
          </div>
        </form>
      </section>

      <section className="grid gap-3">
        <h2 className="font-semibold">Request history</h2>
        {error && <Alert variant="destructive">{error.message}</Alert>}
        {isLoading && <LoadingState className="justify-start py-4" />}
        {!isLoading && !error && items.length === 0 && (
          <p className="rounded-2xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
            You have not submitted any verification requests yet.
          </p>
        )}
        {items.length > 0 && (
          <ul className="grid gap-3">
            {items.map((v) => (
              <li
                key={v.id}
                className="grid gap-2 rounded-2xl border bg-card shadow-soft p-4 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {v.targetType === VERIFICATION_TARGET.OWNER
                        ? 'Owner account'
                        : v.listing?.title || 'Listing'}
                      {' · '}
                      <span className="text-muted-foreground">
                        {VERIFICATION_LEVEL_LABELS[v.requestedLevel]}
                      </span>
                    </p>
                    {v.listing && (
                      <Link
                        to={`/owner/listings/${v.listing.id}/edit`}
                        className="text-xs text-primary hover:underline"
                      >
                        Open listing
                      </Link>
                    )}
                  </div>
                  <Badge variant={STATUS_BADGE[v.status]}>{STATUS_LABEL[v.status]}</Badge>
                </div>
                <p className="text-muted-foreground">{v.note}</p>
                {v.reviewNote && (
                  <p className="rounded-lg border bg-muted/30 p-2 text-xs">
                    <span className="font-medium">Admin note: </span>
                    {v.reviewNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function OwnerVerificationPage() {
  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Verified listings get a badge renters trust. Your documents are encrypted and only our
          admin team can see them. Phone verification alone does not give a badge.
        </p>
      </div>
      <p className="rounded-2xl border bg-card px-4 py-3 text-sm shadow-soft">
        Listing also needs your contact and WhatsApp numbers. Manage them in{' '}
        <Link to="/account#owner-contact" className="font-medium text-primary hover:underline">
          My Account → Contact numbers
        </Link>
        .
      </p>
      <DocumentVerification />
      <OtherVerificationRequests />
    </div>
  );
}
