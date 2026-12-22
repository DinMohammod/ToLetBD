import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ExternalLink,
  FileWarning,
  Flag,
  Inbox,
  Paperclip,
  Search,
  SearchX,
  XCircle,
} from 'lucide-react';
import {
  COMPLAINT_ACTION_LABELS,
  COMPLAINT_REASON_LABELS,
  COMPLAINT_REASON_VALUES,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_STATUS_VALUES,
} from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/dashboard';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState, LoadingState, Skeleton, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toastContext';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';

const STATUS_BADGE = {
  open: 'danger',
  investigating: 'locked',
  resolved: 'free',
  dismissed: 'outline',
};

const fmtDate = (d, withTime = false) =>
  new Date(d).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });

const shortId = (id) => `#${id.slice(-6).toUpperCase()}`;

function StatusBadge({ status }) {
  return (
    <Badge variant={STATUS_BADGE[status] ?? 'outline'}>
      {COMPLAINT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

/** Waits until typing pauses before searching. */
function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ------------------------------------------------------------------ review panel

function PersonCard({ title, person, extra }) {
  if (!person) return null;
  const q = person.phone || person.email || person.name;
  return (
    <div className="grid gap-1.5 rounded-xl border p-3 text-sm">
      <span className="text-xs font-medium text-muted-foreground">{title}</span>
      <p className="font-medium">{person.name}</p>
      <p className="text-xs break-all text-muted-foreground">
        {[person.phone, person.email].filter(Boolean).join(' · ') || 'No contact on file'}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {person.roles.map((r) => (
          <Badge key={r} variant="secondary">
            {r}
          </Badge>
        ))}
        {person.status === 'suspended' && <Badge variant="danger">Suspended</Badge>}
      </div>
      {extra && <p className="text-xs text-muted-foreground">{extra}</p>}
      <Link
        to={`/admin/users?q=${encodeURIComponent(q)}`}
        className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
      >
        Open in Users <ExternalLink className="size-3" aria-hidden />
      </Link>
    </div>
  );
}

function ReviewForm({ complaint, onSaved }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState(
    complaint.status === 'open' ? 'investigating' : complaint.status,
  );
  const [resolutionNote, setResolutionNote] = useState(complaint.resolutionNote);
  const [internalNote, setInternalNote] = useState('');
  const [action, setAction] = useState('');
  const [warningReason, setWarningReason] = useState('');
  const [errors, setErrors] = useState({});

  const canHide = complaint.listing && complaint.listing.status !== 'archived';
  const canWarn = Boolean(complaint.listingOwner);

  const save = useMutation({
    mutationFn: () =>
      api(`/admin/complaints/${complaint.id}`, {
        method: 'PATCH',
        body: {
          status,
          ...(resolutionNote.trim() ? { resolutionNote: resolutionNote.trim() } : {}),
          ...(internalNote.trim() ? { internalNote: internalNote.trim() } : {}),
          ...(action ? { action } : {}),
          ...(action === 'warn_owner' ? { warningReason: warningReason.trim() } : {}),
        },
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['admin-complaint', complaint.id], res);
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      setInternalNote('');
      setAction('');
      setWarningReason('');
      setErrors({});
      toast(`Complaint ${shortId(complaint.id)} saved: ${COMPLAINT_STATUS_LABELS[status]}.`);
      onSaved?.();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details?.length) {
        setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])));
      } else {
        setErrors({ form: err.message });
        toast(err.message, { variant: 'error' });
      }
    },
  });

  const closing = status === 'resolved' || status === 'dismissed';

  return (
    <form
      className="grid gap-4 rounded-2xl border bg-secondary/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3 className="font-semibold">Take action</h3>
      <div className="grid gap-2">
        <Label htmlFor="cr-status">Status</Label>
        <NativeSelect id="cr-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {COMPLAINT_STATUS_VALUES.map((s) => (
            <option key={s} value={s}>
              {COMPLAINT_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="cr-resolution">
          Response to the reporter {closing ? '(required)' : '(optional)'}
        </Label>
        <Textarea
          id="cr-resolution"
          rows={3}
          maxLength={500}
          value={resolutionNote}
          onChange={(e) => setResolutionNote(e.target.value)}
          placeholder="e.g. Thanks for reporting. We contacted the owner and hid the listing."
          aria-invalid={Boolean(errors.resolutionNote)}
        />
        {errors.resolutionNote && (
          <p className="text-sm text-destructive">{errors.resolutionNote}</p>
        )}
        <p className="text-xs text-muted-foreground">
          The reporter sees this on their complaints page.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="cr-internal">Internal note (admins only)</Label>
        <Textarea
          id="cr-internal"
          rows={2}
          maxLength={1000}
          value={internalNote}
          onChange={(e) => setInternalNote(e.target.value)}
          placeholder="e.g. Called the owner, waiting for a reply."
        />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Action (optional)</legend>
        {[
          { value: '', label: 'No action', hint: 'Only update the status and notes.', ok: true },
          {
            value: 'warn_owner',
            label: COMPLAINT_ACTION_LABELS.warn_owner,
            hint: canWarn
              ? 'Records a warning on the owner’s account.'
              : 'Not available: this complaint is not about a listing.',
            ok: canWarn,
          },
          {
            value: 'hide_listing',
            label: COMPLAINT_ACTION_LABELS.hide_listing,
            hint: canHide
              ? 'Takes the listing off the site at once. The owner can fix it and send it again.'
              : complaint.listing
                ? 'The listing is already hidden.'
                : 'Not available: this complaint is not about a listing.',
            ok: canHide,
          },
        ].map((o) => (
          <label
            key={o.value || 'none'}
            className={cn(
              'flex items-start gap-3 rounded-xl border bg-card p-3 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent',
              o.ok ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
            )}
          >
            <input
              type="radio"
              name="cr-action"
              value={o.value}
              checked={action === o.value}
              disabled={!o.ok}
              onChange={() => setAction(o.value)}
              className="mt-0.5 size-4 accent-[var(--primary)]"
            />
            <span className="grid gap-0.5">
              <span className="font-medium">{o.label}</span>
              <span className="text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </label>
        ))}
        {action === 'warn_owner' && (
          <div className="grid gap-2">
            <Label htmlFor="cr-warning">Reason for the warning</Label>
            <Textarea
              id="cr-warning"
              rows={2}
              maxLength={500}
              value={warningReason}
              onChange={(e) => setWarningReason(e.target.value)}
              aria-invalid={Boolean(errors.warningReason)}
            />
            {errors.warningReason && (
              <p className="text-sm text-destructive">{errors.warningReason}</p>
            )}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          To suspend an account, use <strong>Open in Users</strong> above.
        </p>
      </fieldset>

      {errors.form && <Alert variant="destructive">{errors.form}</Alert>}
      <Button type="submit" size="lg" disabled={save.isPending}>
        {save.isPending ? <Spinner /> : <CheckCircle2 aria-hidden />}
        {save.isPending ? 'Saving...' : 'Save action'}
      </Button>
    </form>
  );
}

function ReviewPanel({ id, onClose }) {
  const {
    data: c,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['admin-complaint', id],
    queryFn: () => api(`/admin/complaints/${id}`),
    select: (d) => d.complaint,
    enabled: Boolean(id),
  });

  return (
    <Dialog
      side="right"
      open={Boolean(id)}
      onClose={onClose}
      title={c ? `Complaint ${shortId(c.id)}` : 'Complaint'}
      description={c ? `Filed ${fmtDate(c.createdAt, true)}` : undefined}
    >
      {isLoading && <LoadingState />}
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {c && (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={c.status} />
            <Badge variant="secondary">{COMPLAINT_REASON_LABELS[c.reason] ?? c.reason}</Badge>
            <Badge variant="outline">
              From {c.reporterRole === 'owner' ? 'an owner' : 'a user'}
            </Badge>
          </div>

          <section className="grid gap-2">
            {c.subject && <h3 className="font-semibold">{c.subject}</h3>}
            <p className="rounded-xl bg-secondary/50 p-3 text-sm leading-relaxed whitespace-pre-line">
              {c.details}
            </p>
            {c.attachmentUrl && (
              <a
                href={c.attachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="grid gap-1.5 text-sm"
              >
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Paperclip className="size-3.5" aria-hidden /> Evidence (opens full size)
                </span>
                <img
                  src={c.attachmentUrl}
                  alt="Evidence attached by the reporter"
                  className="max-h-72 w-full rounded-xl border bg-muted object-contain"
                />
              </a>
            )}
          </section>

          {c.listing && (
            <section className="grid gap-1.5 rounded-xl border p-3 text-sm">
              <span className="text-xs font-medium text-muted-foreground">About this listing</span>
              <p className="font-medium">{c.listing.title}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {c.listing.status && <Badge variant="outline">{c.listing.status}</Badge>}
                {c.listing.availability && (
                  <Badge variant="secondary">{c.listing.availability.replace('_', ' ')}</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <Link
                  to={`/admin/listings/${c.listing.id}`}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Inspect as admin <ExternalLink className="size-3" aria-hidden />
                </Link>
                {c.listing.status === 'published' && (
                  <Link
                    to={`/listings/${c.listing.id}`}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Public page <ExternalLink className="size-3" aria-hidden />
                  </Link>
                )}
              </div>
            </section>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <PersonCard
              title="Reported by"
              person={c.reporter}
              extra={`${c.reporter?.complaintsFiled ?? 0} complaint(s) filed in total`}
            />
            <PersonCard
              title="Against (listing owner)"
              person={c.listingOwner}
              extra={
                c.listingOwner &&
                `${c.listingOwner.complaintsAgainst} complaint(s) · ${c.listingOwner.warnings} warning(s)`
              }
            />
          </div>

          {(c.internalNotes.length > 0 || c.actions.length > 0 || c.resolvedAt) && (
            <section className="grid gap-2">
              <h3 className="text-sm font-semibold">History</h3>
              <ol className="grid gap-2 border-l-2 pl-4 text-sm">
                {[
                  ...c.internalNotes.map((n) => ({ ...n, kind: 'note' })),
                  ...c.actions.map((a) => ({ ...a, kind: 'action' })),
                ]
                  .sort((a, b) => new Date(b.at) - new Date(a.at))
                  .map((h, i) => (
                    <li key={i} className="grid gap-0.5">
                      <span className="text-xs text-muted-foreground">
                        {fmtDate(h.at, true)} · {h.by}
                      </span>
                      <span>
                        {h.kind === 'note' ? (
                          h.text
                        ) : (
                          <>
                            <strong>{COMPLAINT_ACTION_LABELS[h.type] ?? h.type}</strong>
                            {h.note ? `: ${h.note}` : ''}
                          </>
                        )}
                      </span>
                    </li>
                  ))}
              </ol>
              {c.resolvedAt && (
                <p className="text-xs text-muted-foreground">
                  Closed {fmtDate(c.resolvedAt, true)} by {c.resolvedBy}
                </p>
              )}
            </section>
          )}

          <ReviewForm key={`${c.id}-${c.updatedAt}`} complaint={c} />
        </div>
      )}
    </Dialog>
  );
}

// ------------------------------------------------------------------ list

function RowSkeleton() {
  return (
    <li className="grid gap-2 rounded-2xl border bg-card p-4 shadow-soft" aria-hidden>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-3.5 w-1/2" />
    </li>
  );
}

function ComplaintRow({ c, onOpen }) {
  return (
    <li className="grid gap-3 rounded-2xl border bg-card p-4 shadow-soft transition-colors hover:border-primary/30 md:grid-cols-[7rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_7rem_auto] md:items-center md:gap-4">
      <div className="flex items-center justify-between gap-2 md:grid md:gap-0.5">
        <span className="font-mono text-xs font-semibold">{shortId(c.id)}</span>
        <span className="text-xs text-muted-foreground">{fmtDate(c.createdAt)}</span>
      </div>
      <div className="grid min-w-0 gap-1">
        <span className="text-xs font-medium text-primary">
          {COMPLAINT_REASON_LABELS[c.reason] ?? c.reason}
        </span>
        <p className="truncate text-sm font-medium">
          {c.subject || c.listing?.title || 'Complaint'}
          {c.hasAttachment && (
            <Paperclip
              className="ml-1.5 inline size-3.5 text-muted-foreground"
              aria-label="Has evidence"
            />
          )}
        </p>
        {c.subject && c.listing && (
          <p className="truncate text-xs text-muted-foreground">Listing: {c.listing.title}</p>
        )}
      </div>
      <div className="min-w-0 text-sm">
        <span className="text-xs text-muted-foreground md:hidden">Reporter: </span>
        <span className="truncate font-medium">{c.reporter?.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {c.reporter?.phone || c.reporter?.email} · {c.reporterRole}
        </span>
      </div>
      <div className="min-w-0 text-sm">
        <span className="text-xs text-muted-foreground md:hidden">Against: </span>
        <span className="truncate">{c.listingOwner?.name ?? '—'}</span>
      </div>
      <div>
        <StatusBadge status={c.status} />
      </div>
      <Button
        size="sm"
        variant={c.status === 'open' ? 'default' : 'outline'}
        onClick={() => onOpen(c.id)}
        className="md:justify-self-end"
      >
        Review &amp; Take Action
      </Button>
    </li>
  );
}

const STATUS_TABS = [{ value: '', label: 'All', stat: 'total' }].concat(
  COMPLAINT_STATUS_VALUES.map((s) => ({ value: s, label: COMPLAINT_STATUS_LABELS[s], stat: s })),
);

export default function AdminComplaintsPage() {
  const [status, setStatus] = useState('open');
  const [reason, setReason] = useState('');
  const [reporterRole, setReporterRole] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const q = useDebounced(search.trim());

  useEffect(() => setPage(1), [status, reason, reporterRole, q]);

  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (status) params.set('status', status);
  if (reason) params.set('reason', reason);
  if (reporterRole) params.set('reporterRole', reporterRole);
  if (q) params.set('q', q);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['admin-complaints', params.toString()],
    queryFn: () => api(`/admin/complaints?${params}`),
    placeholderData: keepPreviousData,
  });
  const stats = data?.stats;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const filtered = Boolean(reason || reporterRole || q);

  return (
    <div className="grid gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Complaint reviews</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review complaints from renters and owners, reply to them, and act on the listing or owner
          involved.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total" value={stats?.total} icon={Inbox} loading={!stats} />
        <StatCard label="Pending" value={stats?.open} icon={Flag} tone="warning" loading={!stats} />
        <StatCard
          label="In review"
          value={stats?.investigating}
          icon={CircleDot}
          tone="info"
          loading={!stats}
        />
        <StatCard
          label="Resolved"
          value={stats?.resolved}
          icon={CheckCircle2}
          tone="success"
          loading={!stats}
        />
        <StatCard
          label="Dismissed"
          value={stats?.dismissed}
          icon={XCircle}
          tone="muted"
          loading={!stats}
        />
      </div>

      <section className="grid gap-3 rounded-2xl border bg-card p-3 shadow-soft sm:p-4">
        <div role="tablist" aria-label="Status" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {STATUS_TABS.map((t) => (
            <button
              key={t.value || 'all'}
              type="button"
              role="tab"
              aria-selected={status === t.value}
              onClick={() => setStatus(t.value)}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
                status === t.value
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {t.label}
              {stats && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs',
                    status === t.value ? 'bg-white/20' : 'bg-secondary',
                  )}
                >
                  {stats[t.stat]}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_13rem_10rem]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search complaints"
              placeholder="Search subject, reporter name or phone, listing title or ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <NativeSelect
            aria-label="Category"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            <option value="">All categories</option>
            {COMPLAINT_REASON_VALUES.map((r) => (
              <option key={r} value={r}>
                {COMPLAINT_REASON_LABELS[r]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Reporter type"
            value={reporterRole}
            onChange={(e) => setReporterRole(e.target.value)}
          >
            <option value="">All reporters</option>
            <option value="user">Renters / users</option>
            <option value="owner">Owners</option>
          </NativeSelect>
        </div>
      </section>

      {error && <Alert variant="destructive">{error.message}</Alert>}

      <div className="hidden px-4 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[7rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_7rem_auto] md:gap-4">
        <span>ID / Date</span>
        <span>Category &amp; subject</span>
        <span>Reporter</span>
        <span>Against</span>
        <span>Status</span>
        <span className="w-40" />
      </div>

      <ul className={cn('grid gap-3 transition-opacity', isFetching && !isLoading && 'opacity-60')}>
        {isLoading && [0, 1, 2, 3].map((i) => <RowSkeleton key={i} />)}
        {data?.items.map((c) => (
          <ComplaintRow key={c.id} c={c} onOpen={setOpenId} />
        ))}
      </ul>

      {data && data.items.length === 0 && (
        <EmptyState
          icon={filtered ? SearchX : FileWarning}
          title={filtered ? 'No complaints match your search' : 'Nothing here'}
          action={
            filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch('');
                  setReason('');
                  setReporterRole('');
                }}
              >
                Clear filters
              </Button>
            ) : null
          }
        >
          {filtered
            ? 'Try another word, or clear the filters.'
            : status
              ? `No ${COMPLAINT_STATUS_LABELS[status].toLowerCase()} complaints right now.`
              : 'No complaints have been filed yet.'}
        </EmptyState>
      )}

      {data && pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft aria-hidden /> Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next <ChevronRight aria-hidden />
          </Button>
        </nav>
      )}

      <ReviewPanel id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
