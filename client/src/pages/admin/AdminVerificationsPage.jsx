import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  Check,
  Clock,
  ExternalLink,
  FileText,
  IdCard,
  ImageOff,
  Inbox,
  Maximize2,
  ScanFace,
  Search,
  SearchX,
  ShieldX,
  UserRound,
  X,
} from 'lucide-react';
import { OWNERSHIP_DOC_LABELS } from '@pp/shared';
import { ListingTypeChips } from '@/components/admin/ListingTypeChips';
import { TierBadge } from '@/components/trust/TrustBadges';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/dashboard';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState, LoadingState, Skeleton, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lightbox } from '@/components/ui/lightbox';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toastContext';
import { api } from '@/lib/api';
import { useProtectedImage } from '@/lib/useProtectedImage';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { VerificationRequestsSection } from './VerificationRequestsSection';

// ------------------------------------------------------------------ helpers

const STATUS = {
  pending: {
    label: 'Pending',
    className: 'border-warning/40 bg-warning/10 text-[oklch(0.5_0.12_60)]',
  },
  approved: { label: 'Approved', className: 'border-success/30 bg-success/10 text-success' },
  rejected: {
    label: 'Rejected',
    className: 'border-destructive/30 bg-destructive/10 text-destructive',
  },
  unverified: { label: 'Not sent', className: 'text-muted-foreground' },
};

function StatusBadge({ status, className }) {
  const s = STATUS[status] ?? STATUS.unverified;
  return (
    <Badge variant="outline" className={cn(s.className, className)}>
      {s.label}
    </Badge>
  );
}

const sent = (part) => part && part.status !== 'unverified';

/**
 * One status per owner, so the counts add up: waiting only if a part is actually waiting for review
 * (the same rule as the Pending verifications count on the admin overview); verified once the ID is
 * approved (the ownership part may still be missing or rejected); rejected if a part was refused;
 * otherwise everything sent so far was approved (e.g. ownership proof approved, ID not sent yet).
 */
function overallStatus(item) {
  const parts = [item.identity, item.ownership];
  if (parts.some((p) => p.status === 'pending')) return 'pending';
  if (item.identity.status === 'approved') return 'approved';
  if (parts.some((p) => p.status === 'rejected')) return 'rejected';
  return 'approved';
}

const lastSent = (item) =>
  [item.identity.submittedAt, item.ownership.submittedAt].filter(Boolean).sort().at(-1);

const fmtDate = (d, withTime = false) =>
  d
    ? new Date(d).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      })
    : '—';

const shortId = (id) => `#${id.slice(-6).toUpperCase()}`;

function DocTypeBadges({ item }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {sent(item.identity) && (
        <Badge variant="secondary">
          <IdCard aria-hidden /> NID + selfie
        </Badge>
      )}
      {sent(item.ownership) && (
        <Badge variant="secondary">
          <FileText aria-hidden />{' '}
          {OWNERSHIP_DOC_LABELS[item.ownership.docType] ?? 'Ownership proof'}
        </Badge>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ review panel

/**
 * A document thumbnail. It loads when the panel opens (each load is recorded in the audit log)
 * and opens full screen for reading small print.
 */
function DocumentCard({ verificationId, kind, label, icon: Icon, onZoom }) {
  const { url, error, loading } = useProtectedImage(
    `/admin/verifications/${verificationId}/documents/${kind}`,
  );
  return (
    <figure className="grid content-start gap-2">
      <figcaption className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden /> {label}
      </figcaption>
      {loading ? (
        <Skeleton className="aspect-[4/3] w-full rounded-xl" />
      ) : error || !url ? (
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground">
          <ImageOff className="size-5" aria-hidden /> {error || 'Could not load'}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onZoom({ src: url, alt: label })}
          className="group relative aspect-[4/3] overflow-hidden rounded-xl border bg-muted"
          aria-label={`Open ${label} full screen`}
        >
          <img src={url} alt="" className="size-full object-contain" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all duration-150 group-hover:bg-black/35 group-hover:opacity-100 group-focus-visible:bg-black/35 group-focus-visible:opacity-100">
            <Maximize2 className="size-6" aria-hidden />
          </span>
        </button>
      )}
    </figure>
  );
}

function ActionSection({ item, part, title }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [confirmReject, setConfirmReject] = useState(false);
  const [error, setError] = useState('');
  const owner = item.owner?.name ?? 'the owner';

  const review = useMutation({
    mutationFn: (action) =>
      api(`/admin/verifications/${item.id}/review`, {
        method: 'POST',
        body: { part, action, ...(note.trim() ? { note: note.trim() } : {}) },
      }),
    onSuccess: (_res, action) => {
      queryClient.invalidateQueries({ queryKey: ['admin-owner-verifications'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setNote('');
      setConfirmReject(false);
      toast(
        action === 'approve'
          ? `${title} approved for ${owner}. Their badge is updated.`
          : `${title} rejected for ${owner}. They can send new photos.`,
      );
    },
    onError: (err) => {
      setError(err.message);
      toast(err.message, { variant: 'error' });
    },
  });

  const reject = () => {
    setError('');
    if (note.trim().length < 5) {
      setError('Write the reason for rejecting (at least 5 characters). The owner will see it.');
      return;
    }
    if (!confirmReject) {
      setConfirmReject(true);
      return;
    }
    review.mutate('reject');
  };

  const pending = review.isPending;
  return (
    <div className="grid gap-3 border-t pt-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`note-${part}`}>
          Admin note / rejection reason{' '}
          <span className="font-normal text-muted-foreground">(required to reject)</span>
        </Label>
        <Textarea
          id={`note-${part}`}
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setConfirmReject(false);
          }}
          placeholder="e.g. The NID photo is blurry. Please take it again in good light."
          aria-invalid={Boolean(error)}
        />
        <p className="text-xs text-muted-foreground">The owner sees this note.</p>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}
      {confirmReject && (
        <Alert variant="warning">
          Reject the {title.toLowerCase()} of {owner}? Click <strong>Confirm reject</strong> to
          continue.
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="bg-success text-white hover:bg-success/90"
          disabled={pending}
          onClick={() => {
            setError('');
            setConfirmReject(false);
            review.mutate('approve');
          }}
        >
          {pending && review.variables === 'approve' ? <Spinner /> : <Check aria-hidden />}
          Approve &amp; Verify
        </Button>
        <Button type="button" variant="destructive" disabled={pending} onClick={reject}>
          {pending && review.variables === 'reject' ? <Spinner /> : <X aria-hidden />}
          {confirmReject ? 'Confirm reject' : 'Reject Request'}
        </Button>
        {confirmReject && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => setConfirmReject(false)}
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

function PartSection({ item, part, title, icon: Icon, docs, children, onZoom }) {
  const p = item[part];
  return (
    <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Icon className="size-4 text-primary" aria-hidden /> {title}
        </h3>
        <StatusBadge status={p.status} />
      </div>
      {!sent(p) ? (
        <p className="text-sm text-muted-foreground">The owner has not sent this yet.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Sent {fmtDate(p.submittedAt, true)}
            {p.reviewedAt && ` · reviewed ${fmtDate(p.reviewedAt)}`}
          </p>
          {children}
          <div className={cn('grid gap-3', docs.length > 1 ? 'sm:grid-cols-3' : 'sm:max-w-xs')}>
            {docs.map((d) => (
              <DocumentCard key={d.kind} verificationId={item.id} {...d} onZoom={onZoom} />
            ))}
          </div>
          {p.reviewNote && (
            <p className="rounded-lg bg-secondary/60 px-3 py-2 text-sm">
              <span className="text-xs text-muted-foreground">Note sent to owner: </span>
              {p.reviewNote}
            </p>
          )}
          {p.status === 'pending' && <ActionSection item={item} part={part} title={title} />}
        </>
      )}
    </section>
  );
}

function OwnerCard({ item }) {
  const ownerId = item.owner?.id;
  const { data: u, isLoading } = useQuery({
    queryKey: ['admin-user', ownerId],
    queryFn: () => api(`/admin/users/${ownerId}`),
    select: (d) => d.user,
    enabled: Boolean(ownerId),
  });
  const rows = [
    ['Phone', item.owner?.phone],
    ['Email', item.owner?.email],
    ['Contact number', u?.contactPhone],
    ['WhatsApp', u?.whatsappPhone],
    ['Account created', u ? fmtDate(u.createdAt) : null],
    ['Account status', u?.status],
    [
      'Listings',
      item.owner?.listings
        ? `${item.owner.listings.total} total · ${item.owner.listings.live} live`
        : null,
    ],
  ];
  return (
    <section className="grid content-start gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex items-center gap-3">
        {u?.avatarUrl ? (
          <img src={u.avatarUrl} alt="" className="size-12 rounded-full border object-cover" />
        ) : (
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="size-6" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold">{item.owner?.name ?? 'Owner'}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <TierBadge tier={item.owner?.tier} />
            {item.owner?.roles?.map((r) => (
              <Badge key={r} variant="secondary">
                {r}
              </Badge>
            ))}
          </div>
        </div>
      </div>
      <dl className="grid gap-2 text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-dashed pb-2 last:border-0"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium break-all">
              {isLoading && value === undefined ? <Skeleton className="h-4 w-24" /> : value || '—'}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Listings by type</span>
        <ListingTypeChips listings={item.owner?.listings} ownerId={item.owner?.id} />
      </div>
      {item.owner?.phone && (
        <Link
          to={`/admin/users?q=${encodeURIComponent(item.owner.phone)}`}
          className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Open in Users <ExternalLink className="size-3" aria-hidden />
        </Link>
      )}
    </section>
  );
}

function ReviewPanel({ item, onClose }) {
  const [zoomed, setZoomed] = useState(null);
  return (
    <>
      <Dialog
        side="right"
        open={Boolean(item)}
        onClose={onClose}
        className="max-w-5xl"
        title={item ? `Verification ${shortId(item.id)}` : 'Verification'}
        description={
          item ? `${item.owner?.name ?? 'Owner'} · last sent ${fmtDate(lastSent(item))}` : undefined
        }
      >
        {item && (
          <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <OwnerCard item={item} />
            <div className="grid min-w-0 gap-4">
              <PartSection
                item={item}
                part="identity"
                title="ID verification"
                icon={IdCard}
                onZoom={setZoomed}
                docs={[
                  { kind: 'nid_front', label: 'NID front', icon: IdCard },
                  { kind: 'nid_back', label: 'NID back', icon: IdCard },
                  { kind: 'selfie', label: 'Live selfie', icon: ScanFace },
                ]}
              >
                {item.identity.livenessPrompt && (
                  <p className="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
                    Check the selfie shows: <strong>{item.identity.livenessPrompt}</strong>
                  </p>
                )}
              </PartSection>
              <PartSection
                item={item}
                part="ownership"
                title="Ownership proof"
                icon={FileText}
                onZoom={setZoomed}
                docs={[
                  {
                    kind: 'ownership',
                    label: OWNERSHIP_DOC_LABELS[item.ownership.docType] ?? 'Document',
                    icon: FileText,
                  },
                ]}
              >
                {item.identity.status !== 'approved' && (
                  <p className="text-xs text-muted-foreground">
                    Fully Verified also needs the ID approved.
                  </p>
                )}
              </PartSection>
            </div>
          </div>
        )}
      </Dialog>
      <Lightbox src={zoomed?.src} alt={zoomed?.alt} onClose={() => setZoomed(null)} />
    </>
  );
}

// ------------------------------------------------------------------ queue

function RowSkeleton() {
  return (
    <li className="grid gap-2 rounded-2xl border bg-card p-4 shadow-soft" aria-hidden>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-3.5 w-1/2" />
      <Skeleton className="h-5 w-24" />
    </li>
  );
}

const ROW_GRID =
  'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_7.5rem_auto] md:items-center md:gap-4';

function QueueRow({ item, onOpen }) {
  const status = overallStatus(item);
  return (
    <li
      className={cn(
        'grid gap-3 rounded-2xl border bg-card p-4 shadow-soft transition-colors hover:border-primary/30',
        ROW_GRID,
      )}
    >
      <div className="min-w-0">
        <p className="truncate font-medium">{item.owner?.name ?? 'Owner'}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[item.owner?.phone, item.owner?.email].filter(Boolean).join(' · ') || 'No contact'}
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">{shortId(item.id)}</p>
      </div>
      <DocTypeBadges item={item} />
      <div className="text-xs text-muted-foreground">
        <span className="md:hidden">Sent </span>
        {fmtDate(lastSent(item))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={status} />
      </div>
      <Button
        size="sm"
        variant={status === 'pending' ? 'default' : 'outline'}
        onClick={() => onOpen(item.id)}
        className="md:justify-self-end"
      >
        {status === 'pending' ? 'Review' : 'View Details'}
      </Button>
    </li>
  );
}

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

export default function AdminVerificationsPage() {
  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);

  // Every submission at once (the API returns up to 200): counts, tabs and search work on this list.
  const {
    data = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['admin-owner-verifications', 'all'],
    queryFn: () => api('/admin/verifications?status=all'),
    select: (d) => d.items,
  });

  const counts = useMemo(() => {
    const c = { all: data.length, pending: 0, approved: 0, rejected: 0 };
    for (const item of data) c[overallStatus(item)] += 1;
    return c;
  }, [data]);

  const q = search.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const visible = data
    .filter((item) => tab === 'all' || overallStatus(item) === tab)
    .filter((item) => {
      if (!q) return true;
      const o = item.owner ?? {};
      return (
        o.name?.toLowerCase().includes(q) ||
        o.email?.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && o.phone?.includes(qDigits)) ||
        item.id.toLowerCase().includes(q.replace('#', ''))
      );
    })
    // Oldest waiting first, so nobody waits too long; otherwise newest first.
    .sort((a, b) =>
      tab === 'pending'
        ? String(lastSent(a)).localeCompare(String(lastSent(b)))
        : String(lastSent(b)).localeCompare(String(lastSent(a))),
    );
  const openItem = data.find((i) => i.id === openId) ?? null;

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Owner Verifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check each owner&apos;s NID, live selfie and ownership proof, then approve or reject.
          Approving updates the badge on all their listings.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total requests" value={counts.all} icon={Inbox} loading={isLoading} />
        <StatCard
          label="Pending review"
          value={counts.pending}
          icon={Clock}
          tone="warning"
          loading={isLoading}
        />
        <StatCard
          label="Approved / Verified"
          value={counts.approved}
          icon={BadgeCheck}
          tone="success"
          loading={isLoading}
        />
        <StatCard
          label="Rejected"
          value={counts.rejected}
          icon={ShieldX}
          tone="muted"
          loading={isLoading}
        />
      </div>

      <section className="grid gap-3 rounded-2xl border bg-card p-3 shadow-soft sm:p-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
        <div role="tablist" aria-label="Status" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
                tab === t.value
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {t.label}
              <span
                className={cn(
                  'rounded-full px-1.5 text-xs',
                  tab === t.value ? 'bg-white/20' : 'bg-secondary',
                )}
              >
                {counts[t.value]}
              </span>
            </button>
          ))}
        </div>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search verifications"
            placeholder="Search owner name, phone, email or ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </section>

      {error && <Alert variant="destructive">{error.message}</Alert>}

      {!isLoading && !error && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {visible.length} {visible.length === 1 ? 'request' : 'requests'}
          {q ? ` matching “${search.trim()}”` : ''}
        </p>
      )}

      <div
        className={cn('hidden px-4 text-xs font-medium text-muted-foreground md:grid', ROW_GRID)}
        aria-hidden
      >
        <span>Owner</span>
        <span>Documents</span>
        <span>Sent</span>
        <span>Status</span>
        <span className="w-28" />
      </div>

      <ul className="grid gap-3">
        {isLoading && [0, 1, 2].map((i) => <RowSkeleton key={i} />)}
        {visible.map((item) => (
          <QueueRow key={item.id} item={item} onOpen={setOpenId} />
        ))}
      </ul>

      {!isLoading && !error && visible.length === 0 && (
        <EmptyState
          icon={q ? SearchX : BadgeCheck}
          title={
            q
              ? 'No requests match your search'
              : tab === 'pending'
                ? 'No pending verification requests'
                : 'Nothing here yet'
          }
          action={
            q ? (
              <Button variant="outline" onClick={() => setSearch('')}>
                Clear search
              </Button>
            ) : null
          }
        >
          {q
            ? 'Try a name, phone number, email or request ID.'
            : tab === 'pending'
              ? 'You are all caught up. New owner submissions will appear here.'
              : 'Requests will show here once owners send their documents.'}
        </EmptyState>
      )}

      {isLoading && <LoadingState className="sr-only" />}

      <VerificationRequestsSection />

      <ReviewPanel item={openItem} onClose={() => setOpenId(null)} />
    </div>
  );
}
