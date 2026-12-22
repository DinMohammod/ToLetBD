import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, MessageCircle } from 'lucide-react';
import { MapPicker } from '@/components/listings/MapPicker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { t } from '@/lib/catalog';
import {
  STATUS_BADGE,
  availabilityLabel,
  formatRent,
  placeName,
  statusLabel,
} from '@/lib/listings';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

function Row({ label, children }) {
  return (
    <div className="grid gap-0.5 border-b py-2 text-sm sm:grid-cols-[10rem_1fr] sm:gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium break-words">{children}</dd>
    </div>
  );
}

export default function AdminListingReviewPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState(null);
  const {
    data: l,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-listing', id],
    queryFn: () => api(`/admin/listings/${id}`),
    select: (d) => d.listing,
    staleTime: Infinity, // each load is an audited view of locked information
  });

  const review = useMutation({
    mutationFn: ({ action, body }) =>
      api(`/admin/listings/${id}/${action}`, { method: 'POST', body }),
    onSuccess: (_res, { action }) => {
      setMessage({
        ok: true,
        text:
          action === 'approve'
            ? msg('Approved. The listing is live.')
            : msg('Sent back to the owner.'),
      });
      queryClient.invalidateQueries({ queryKey: ['admin-listings'] });
      refetch();
    },
    onError: (err) => setMessage({ ok: false, text: err.details?.[0]?.message || err.message }),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;

  const pending = l.status === 'pending';
  const filled = l.fields.filter((f) => l.details[f.key] !== undefined);
  const show = (f, v) =>
    Array.isArray(v)
      ? v.map((x) => t(f.options?.find((o) => o.value === x)?.label) || x).join(', ')
      : f.type === 'select'
        ? t(f.options?.find((o) => o.value === v)?.label) || v
        : f.type === 'boolean'
          ? v
            ? msg('Yes')
            : msg('No')
          : `${v}${f.unit ? ` ${f.unit}` : ''}`;

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <Link
        to="/admin/listings"
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('All listings')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">{l.title}</h1>
          <p className="text-sm text-muted-foreground">
            {msg('{t} · form version {formVersion} · revision {revision}', {
              t: t(l.subcategory.name),
              formVersion: l.formVersion,
              revision: l.revision,
            })}
          </p>
        </div>
        <Badge variant={STATUS_BADGE[l.status]}>{statusLabel(l.status)}</Badge>
      </div>
      {message && <Alert variant={message.ok ? 'success' : 'destructive'}>{message.text}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          {l.photos.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {l.photos.map((p, i) => (
                <li key={p.id}>
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block aspect-[4/3] overflow-hidden rounded-lg bg-muted"
                  >
                    <img
                      src={p.thumbUrl}
                      alt={msg('Photo {value}', { value: i + 1 })}
                      className="size-full object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
          <section>
            <h2 className="mb-1 font-semibold">{msg('Public information')}</h2>
            <dl>
              <Row label={msg('Rent')}>{formatRent(l.rent)}</Row>
              <Row label={msg('Area')}>{placeName(l.location)}</Row>
              <Row label={msg('Available from')}>{l.availableFrom}</Row>
              <Row label={msg('Availability')}>{availabilityLabel(l.availability)}</Row>
              <Row label={msg('Description')}>
                <span className="font-normal whitespace-pre-line">{l.description}</span>
              </Row>
              {filled.map((f) => (
                <Row key={f.key} label={t(f.label)}>
                  {show(f, l.details[f.key])}
                </Row>
              ))}
            </dl>
          </section>

          {l.private && (
            <section className="grid gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <Lock className="size-4" aria-hidden /> {msg('Locked information')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {msg(
                  'Your view of this is recorded in the audit log. Check that it matches the photos and area, and that the numbers are not in the description.',
                )}
              </p>
              <dl>
                {l.private.phones.map((p, i) => (
                  <Row key={i} label={msg('Number {value}', { value: i + 1 })}>
                    {p.number}
                    {p.whatsapp && (
                      <Badge variant="free" className="ml-2">
                        <MessageCircle /> WhatsApp
                      </Badge>
                    )}
                  </Row>
                ))}
                <Row label={msg('Address')}>{l.private.address}</Row>
              </dl>
              <MapPicker value={l.private.geo} readOnly className="h-60" />
            </section>
          )}
        </div>

        <aside className="grid gap-4 lg:sticky lg:top-20">
          {l.owner && (
            <section className="rounded-xl border p-4 text-sm">
              <h2 className="mb-1 font-semibold">{msg('Owner')}</h2>
              <dl>
                <Row label={msg('Name')}>{l.owner.name}</Row>
                <Row label={msg('Account contact')}>{l.owner.phone || l.owner.email}</Row>
                <Row label={msg('Roles')}>{l.owner.roles.join(', ')}</Row>
                <Row label={msg('Joined')}>{formatDate(l.owner.joinedAt)}</Row>
              </dl>
            </section>
          )}
          {pending ? (
            <section className="grid gap-3 rounded-xl border p-4">
              <h2 className="font-semibold">{msg('Decision')}</h2>
              <Button
                disabled={review.isPending}
                onClick={() => review.mutate({ action: 'approve', body: { revision: l.revision } })}
              >
                {msg('Approve and publish')}
              </Button>
              <div className="grid gap-2">
                <label htmlFor="reason" className="text-sm font-medium">
                  {msg('Or ask for changes')}
                </label>
                <Textarea
                  id="reason"
                  rows={3}
                  maxLength={500}
                  placeholder={msg('What should the owner fix? They will see this.')}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <Button
                  variant="outline"
                  disabled={review.isPending || reason.trim().length < 5}
                  onClick={() =>
                    review.mutate({ action: 'reject', body: { revision: l.revision, reason } })
                  }
                >
                  {msg('Send back to owner')}
                </Button>
              </div>
            </section>
          ) : (
            <p className="rounded-xl border p-4 text-sm text-muted-foreground">
              {msg('This listing is not waiting for review.')}
              {l.rejectionReason && ` Last request to the owner: ${l.rejectionReason}`}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
