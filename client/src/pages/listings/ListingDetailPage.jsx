import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flag,
  ImageOff,
  Lock,
  IdCard,
  MapPin,
  MessageCircle,
  Phone,
  Unlock,
} from 'lucide-react';
import {
  COMPLAINT_REASON_LABELS,
  COMPLAINT_REASON_VALUES,
  FIELD_SECTION_KEYS,
  VISIT_STATUS_LABELS,
  VISIT_TIME_SLOT_LABELS,
  VISIT_TIME_SLOT_VALUES,
} from '@pp/shared';
import { useAuth } from '@/auth/context';
import { MapPicker } from '@/components/listings/MapPicker';
import { ReviewsSection } from '@/components/reviews/ReviewsSection';
import { NameplatePhoto } from '@/components/trust/NameplatePhoto';
import { SafetyChecklistDialog } from '@/components/trust/SafetyChecklistDialog';
import { PosterBadge, TierBadge } from '@/components/trust/TrustBadges';
import { tierHelp } from '@/lib/trust';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useMySubscription } from '@/lib/subscriptions';
import { useUserDashboard } from '@/lib/categoryPacks';
import { useToast } from '@/components/ui/toastContext';
import { sectionLabel, t } from '@/lib/catalog';
import { formatBdt } from '@/lib/pricing';
import { ListingCard, ListingGrid, RentPrice } from '@/components/listings/ListingCard';
import {
  AVAILABILITY_BADGE,
  availabilityLabel,
  placeName,
  usePublicListings,
} from '@/lib/listings';
import { NotFoundPage } from '@/pages/StatusPages';
import { LoadingState, Spinner } from '@/components/ui/feedback';

function Gallery({ photos }) {
  const [i, setI] = useState(0);
  const [failedIds, setFailedIds] = useState(() => new Set());
  if (!photos.length) return null;
  const p = photos[i];
  const markFailed = (photoId) =>
    setFailedIds((prev) => {
      if (prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.add(photoId);
      return next;
    });
  return (
    <div className="grid gap-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-muted shadow-soft sm:aspect-[16/10]">
        {failedIds.has(p.id) ? (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-10" aria-hidden />
          </div>
        ) : (
          <img
            src={p.url}
            alt={`Photo ${i + 1} of ${photos.length}`}
            onError={() => markFailed(p.id)}
            className="size-full object-cover"
          />
        )}
        {photos.length > 1 && (
          <>
            <Button
              size="icon"
              variant="secondary"
              className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-card/90 shadow-lift backdrop-blur hover:bg-card"
              aria-label="Previous photo"
              onClick={() => setI((i - 1 + photos.length) % photos.length)}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon"
              variant="secondary"
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-card/90 shadow-lift backdrop-blur hover:bg-card"
              aria-label="Next photo"
              onClick={() => setI((i + 1) % photos.length)}
            >
              <ChevronRight />
            </Button>
            <span className="absolute right-3 bottom-3 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
              {i + 1} / {photos.length}
            </span>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((ph, j) => (
            <button
              key={ph.id}
              type="button"
              onClick={() => setI(j)}
              aria-label={`Show photo ${j + 1}`}
              aria-current={j === i}
              className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 bg-muted transition-[border-color,opacity] duration-150 ${j === i ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100'}`}
            >
              {failedIds.has(ph.id) ? (
                <div className="flex size-full items-center justify-center text-muted-foreground">
                  <ImageOff className="size-4" aria-hidden />
                </div>
              ) : (
                <img
                  src={ph.thumbUrl}
                  alt=""
                  onError={() => markFailed(ph.id)}
                  className="size-full object-cover"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function detailValue(f, v) {
  if (Array.isArray(v))
    return v.map((x) => t(f.options?.find((o) => o.value === x)?.label) || x).join(', ');
  if (f.type === 'select') return t(f.options?.find((o) => o.value === v)?.label) || v;
  if (f.type === 'boolean') return v ? 'Yes' : 'No';
  return f.unit ? `${v} ${f.unit}` : String(v);
}

function RelatedListings({ subcategoryKey, excludeId, subcategoryName }) {
  const { data } = usePublicListings({ subcategory: subcategoryKey, limit: '5' });
  const items = (data?.items ?? []).filter((item) => item.id !== excludeId).slice(0, 4);
  if (!items.length) return null;
  return (
    <section className="grid gap-3 border-t pt-6" aria-labelledby="related-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="related-title" className="text-lg font-semibold">
          More in {subcategoryName}
        </h2>
        <Button asChild variant="outline" size="sm">
          <Link to={`/listings?subcategory=${subcategoryKey}`}>View all</Link>
        </Button>
      </div>
      <ListingGrid>
        {items.map((item) => (
          <ListingCard key={item.id} listing={item} />
        ))}
      </ListingGrid>
    </section>
  );
}

function VisitRequestCard({ listing }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [preferredDate, setPreferredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('afternoon');
  const [note, setNote] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [sentMsg, setSentMsg] = useState('');

  const { data: myVisits = [] } = useQuery({
    queryKey: ['my-visits', user?.id ?? 'guest'],
    queryFn: () => api('/visits/my'),
    select: (d) => d.items,
    enabled: isAuthenticated,
  });

  const activeVisit = myVisits.find(
    (v) => v.listingId === listing.id && (v.status === 'pending' || v.status === 'approved'),
  );

  const submit = useMutation({
    mutationFn: () =>
      api(`/visits/listing/${listing.id}`, {
        method: 'POST',
        body: { preferredDate, timeSlot, note },
      }),
    onSuccess: () => {
      setOpen(false);
      setNote('');
      setErrMsg('');
      setSentMsg('Visit request sent to the owner.');
      queryClient.invalidateQueries({ queryKey: ['my-visits'] });
    },
    onError: (err) => setErrMsg(err.details?.[0]?.message || err.message),
  });

  return (
    <div className="grid gap-3 rounded-2xl border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <CalendarCheck className="size-4 text-primary" aria-hidden /> Free visit request
        </h2>
        {activeVisit && (
          <Badge variant="visit">{VISIT_STATUS_LABELS[activeVisit.status]?.en}</Badge>
        )}
      </div>

      {sentMsg && <Alert variant="success">{sentMsg}</Alert>}

      {activeVisit ? (
        <div className="grid gap-1 text-sm">
          <p>
            <span className="text-muted-foreground">Date:</span>{' '}
            <span className="font-medium">{activeVisit.preferredDate}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Time:</span>{' '}
            <span className="font-medium">
              {VISIT_TIME_SLOT_LABELS[activeVisit.timeSlot]?.en ?? activeVisit.timeSlot}
            </span>
          </p>
          {activeVisit.ownerResponse && (
            <p className="text-xs text-muted-foreground">Owner: {activeVisit.ownerResponse}</p>
          )}
          <Link to="/account" className="mt-1 text-xs font-medium text-primary hover:underline">
            Manage in My account
          </Link>
        </div>
      ) : listing.availability === 'rented' ? (
        <p className="text-sm text-muted-foreground">
          Visits are unavailable while this property is rented.
        </p>
      ) : !open ? (
        <>
          <p className="text-xs text-muted-foreground">
            Request a viewing slot for free without sharing phone numbers.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!isAuthenticated) {
                navigate('/login', { state: { from: `/listings/${listing.id}` } });
                return;
              }
              setOpen(true);
            }}
          >
            Request a free visit
          </Button>
        </>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErrMsg('');
            submit.mutate();
          }}
        >
          {errMsg && <Alert variant="destructive">{errMsg}</Alert>}
          <div className="grid gap-1.5">
            <Label htmlFor="visit-date">Preferred date</Label>
            <Input
              id="visit-date"
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="visit-slot">Time slot</Label>
            <NativeSelect
              id="visit-slot"
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value)}
            >
              {VISIT_TIME_SLOT_VALUES.map((s) => (
                <option key={s} value={s}>
                  {VISIT_TIME_SLOT_LABELS[s].en}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="visit-note">Note (optional)</Label>
            <Textarea
              id="visit-note"
              rows={2}
              maxLength={300}
              placeholder="Do not include phone numbers or links"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={submit.isPending}>
              {submit.isPending ? 'Sending...' : 'Send request'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function ReportListingCard({ listing }) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('wrong_contact');
  const [details, setDetails] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [sentMsg, setSentMsg] = useState('');

  const submit = useMutation({
    mutationFn: () =>
      api(`/complaints/listing/${listing.id}`, {
        method: 'POST',
        body: { reason, details },
      }),
    onSuccess: () => {
      setOpen(false);
      setDetails('');
      setErrMsg('');
      setSentMsg('Report submitted. Our team will review this listing.');
    },
    onError: (err) => setErrMsg(err.details?.[0]?.message || err.message),
  });

  return (
    <div className="grid gap-3 rounded-2xl border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Flag className="size-4 text-muted-foreground" aria-hidden /> Report a problem
        </h2>
      </div>
      {sentMsg && <Alert variant="success">{sentMsg}</Alert>}
      {!open ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto justify-start px-0 py-1 text-left whitespace-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
          onClick={() => {
            if (!isAuthenticated) {
              navigate('/login', { state: { from: `/listings/${listing.id}` } });
              return;
            }
            setSentMsg('');
            setErrMsg('');
            setOpen(true);
          }}
        >
          Report misleading info, wrong contact or suspected fraud
        </Button>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErrMsg('');
            submit.mutate();
          }}
        >
          {errMsg && <Alert variant="destructive">{errMsg}</Alert>}
          <div className="grid gap-1.5">
            <Label htmlFor="report-reason">Reason</Label>
            <NativeSelect
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {COMPLAINT_REASON_VALUES.map((r) => (
                <option key={r} value={r}>
                  {COMPLAINT_REASON_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-details">Details</Label>
            <Textarea
              id="report-details"
              rows={3}
              maxLength={1000}
              placeholder="Describe what went wrong (at least 10 characters)"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              required
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={submit.isPending || details.trim().length < 10}
            >
              {submit.isPending ? 'Submitting...' : 'Submit report'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Public view: free information by default, plus decrypted contact & map pin once unlocked. */
export default function ListingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [unlockError, setUnlockError] = useState('');
  const [checklistOpen, setChecklistOpen] = useState(false);
  const toast = useToast();
  const paymentStatus = searchParams.get('payment');

  const {
    data: l,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['listing', id, user?.id ?? 'guest'],
    queryFn: () => api(`/listings/${id}`),
    select: (d) => d.listing,
    retry: (n, err) => err?.status !== 404 && n < 1,
  });

  // Plan credit, if any. Admins never buy plans.
  const isAdmin = Boolean(user?.roles?.includes('admin'));
  const { data: wallet } = useMySubscription(isAuthenticated && !isAdmin);
  const credit = wallet?.subscription?.remainingCredit ?? null;
  // Owners don't buy seeker packs, so no pack hints for them.
  const isOwnerAccount = Boolean(user?.roles?.includes('owner') || user?.roles?.includes('agent'));
  const { data: seeker } = useUserDashboard(isAuthenticated && !isAdmin && !isOwnerAccount);

  const unlockMutation = useMutation({
    // Credit first: the server unlocks with plan credit when there is enough (never twice), and
    // otherwise answers needsPayment, so the one-time payment starts instead.
    mutationFn: async () => {
      const res = await api(`/listings/${id}/unlock`, { method: 'POST' });
      if (!res.needsPayment) return res;
      return api(`/payments/unlock/${id}`, { method: 'POST' });
    },
    onSuccess: (res) => {
      if (res.alreadyUnlocked || res.unlocked) {
        setChecklistOpen(false);
        queryClient.invalidateQueries({ queryKey: ['listing', id] });
        queryClient.invalidateQueries({ queryKey: ['my-unlocks'] });
        queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
        queryClient.invalidateQueries({ queryKey: ['user-dashboard'] });
        if (res.source === 'pack' && res.pack) {
          toast(`Unlocked free with your ${res.pack.name}. ${res.pack.remainingUnlocks} left.`);
        }
        if (res.source === 'credit' && res.chargedBdt) {
          toast(`Unlocked with ${formatBdt(res.chargedBdt)} credit. ৳${res.remainingCredit} left.`);
        }
        return;
      }
      if (res.gatewayUrl) {
        if (res.gatewayUrl.startsWith(window.location.origin)) {
          const next = new URL(res.gatewayUrl);
          navigate(`${next.pathname}${next.search}`);
        } else {
          window.location.assign(res.gatewayUrl);
        }
      }
    },
    onError: (err) => {
      setChecklistOpen(false);
      setUnlockError(err.message);
    },
  });

  // The safety checklist comes first; only its Confirm & Unlock button starts the payment.
  const onUnlock = () => {
    setUnlockError('');
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/listings/${id}` } });
      return;
    }
    setChecklistOpen(true);
  };

  const bookmarkMutation = useMutation({
    mutationFn: (shouldSave) => api(`/bookmarks/${id}`, { method: shouldSave ? 'POST' : 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['listing', id] });
      queryClient.invalidateQueries({ queryKey: ['my-bookmarks'] });
    },
  });

  const onToggleBookmark = () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/listings/${id}` } });
      return;
    }
    bookmarkMutation.mutate(!l.bookmarked);
  };

  if (isLoading) return <LoadingState />;
  if (error?.status === 404) return <NotFoundPage />;
  if (error) return <Alert variant="destructive">Could not load this listing.</Alert>;

  const price = l.unlockPrice?.amountBdt ?? 0;
  // Category packs: only a pack for THIS listing's property type can cover it.
  const typeKey = l.subcategory.key;
  const typeName = t(l.subcategory.name);
  const livePacks = (seeker?.packs ?? []).filter((p) => p.status === 'active');
  const packLeft = livePacks
    .filter((p) => p.categorySlug === typeKey)
    .reduce((n, p) => n + p.remainingUnlocks, 0);
  const hadPackHere = (seeker?.packs ?? []).some(
    (p) => p.categorySlug === typeKey && p.status !== 'expired',
  );
  const otherPack = livePacks.find((p) => p.categorySlug !== typeKey);
  const canUsePack = price > 0 && packLeft > 0;
  const canUseCredit = !canUsePack && price > 0 && credit !== null && credit >= price;

  const filled = l.fields.filter((f) => l.details[f.key] !== undefined);
  const sections = FIELD_SECTION_KEYS.map((s) => ({
    key: s,
    fields: filled.filter((f) => (f.section || 'details') === s),
  })).filter((s) => s.fields.length);

  return (
    <div className="grid grid-cols-1 gap-5 sm:gap-6">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
      >
        <Link to="/categories" className="transition-colors hover:text-primary">
          Categories
        </Link>
        <ChevronRight className="size-3" aria-hidden />
        <Link
          to={`/categories/${l.subcategory.key}`}
          className="transition-colors hover:text-primary"
        >
          {t(l.subcategory.name)}
        </Link>
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-8">
        <div className="grid min-w-0 gap-6">
          <Gallery photos={l.photos} />
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={AVAILABILITY_BADGE[l.availability]}>
                {availabilityLabel(l.availability)}
              </Badge>
              <TierBadge tier={l.verificationTier} />
              <PosterBadge postedBy={l.postedBy} />
              <Button
                type="button"
                variant={l.bookmarked ? 'secondary' : 'outline'}
                size="sm"
                className="ml-auto"
                disabled={bookmarkMutation.isPending}
                onClick={onToggleBookmark}
              >
                <Bookmark className={l.bookmarked ? 'fill-current' : ''} aria-hidden />
                {l.bookmarked ? 'Saved' : 'Save'}
              </Button>
            </div>
            <h1 className="text-2xl leading-tight font-bold sm:text-3xl">{l.title}</h1>
            <RentPrice
              rent={l.rent}
              className="[&>span:first-child]:text-3xl [&>span:first-child]:text-primary"
            />
            <p className="flex items-start gap-1.5 text-muted-foreground">
              <MapPin className="mt-1 size-4 shrink-0" aria-hidden /> {placeName(l.location)}
            </p>
            <p className="text-xs text-muted-foreground">{tierHelp(l.verificationTier)}</p>
            {l.lastConfirmedAt && l.availability === 'available' && (
              <p className="flex items-center gap-1.5 text-sm text-success">
                <CheckCircle2 className="size-4" aria-hidden /> Owner confirmed it is still
                available on{' '}
                {new Date(l.lastConfirmedAt).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
            )}
            {l.availableFrom && (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarDays className="size-4" aria-hidden /> Available from{' '}
                {new Date(l.availableFrom).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
            )}
          </div>

          <div className="grid gap-6 rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b pb-4">
              <h2 className="text-lg font-semibold">Property information</h2>
              <Badge variant="free">
                <Unlock aria-hidden /> Free to view
              </Badge>
            </div>
            <section className="grid gap-2">
              <h3 className="font-semibold">About this place</h3>
              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90 sm:text-base">
                {l.description}
              </p>
            </section>

            {sections.map((s) => (
              <section key={s.key} className="grid gap-2">
                <h3 className="font-semibold">{sectionLabel(s.key)}</h3>
                <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
                  {s.fields.map((f) => (
                    <div
                      key={f.key}
                      className="flex justify-between gap-3 border-b border-dashed py-2.5"
                    >
                      <dt className="text-muted-foreground">{t(f.label)}</dt>
                      <dd className="text-right font-medium">{detailValue(f, l.details[f.key])}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <ReviewsSection listingId={l.id} />
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:sticky lg:top-24">
          <aside
            aria-label="Contact details"
            className={
              l.unlocked && l.private
                ? 'grid gap-4 rounded-2xl border border-success/30 bg-card p-5 shadow-lift'
                : 'grid gap-4 overflow-hidden rounded-2xl border border-primary/25 bg-card p-5 shadow-lift'
            }
          >
            {paymentStatus === 'success' && (
              <Alert variant="success">
                Payment confirmed! Contact details are unlocked below.
              </Alert>
            )}
            {paymentStatus === 'failed' && (
              <Alert variant="destructive">Payment failed. No charge was completed.</Alert>
            )}
            {paymentStatus === 'cancelled' && (
              <Alert>Payment was cancelled. You can unlock whenever you are ready.</Alert>
            )}

            {l.unlocked && l.private ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Unlock className="size-4 text-primary" aria-hidden /> Contact &amp; location
                  </h2>
                  <Badge variant="free">Already Unlocked</Badge>
                </div>
                <ul className="grid gap-2 text-sm">
                  {l.private.phones.map((p, idx) => (
                    <li
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2.5"
                    >
                      <a
                        href={`tel:${p.number}`}
                        className="flex items-center gap-2 rounded-lg font-mono text-base font-semibold text-primary hover:underline"
                      >
                        <Phone className="size-4" aria-hidden /> {p.number}
                      </a>
                      {p.whatsapp && (
                        <a href={`https://wa.me/88${p.number}`} target="_blank" rel="noreferrer">
                          <Badge variant="free">
                            <MessageCircle className="size-3" aria-hidden /> WhatsApp
                          </Badge>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
                {l.private.ownerContact &&
                  (l.private.ownerContact.contactPhone || l.private.ownerContact.whatsappPhone) && (
                    <div className="grid gap-2 border-t pt-3 text-sm">
                      <span className="text-xs text-muted-foreground">Owner contact</span>
                      {l.private.ownerContact.contactPhone && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2">
                          <span className="text-xs text-muted-foreground">Normal Phone</span>
                          <a
                            href={`tel:${l.private.ownerContact.contactPhone}`}
                            className="flex items-center gap-1.5 font-mono font-semibold text-primary hover:underline"
                          >
                            <Phone className="size-3.5" aria-hidden />
                            {l.private.ownerContact.contactPhone}
                          </a>
                        </div>
                      )}
                      {l.private.ownerContact.whatsappPhone && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2">
                          <span className="text-xs text-muted-foreground">WhatsApp</span>
                          <a
                            href={`https://wa.me/88${l.private.ownerContact.whatsappPhone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 font-mono font-semibold text-primary hover:underline"
                          >
                            <MessageCircle className="size-3.5" aria-hidden />
                            {l.private.ownerContact.whatsappPhone}
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                <div className="grid gap-1 border-t pt-3 text-sm">
                  <span className="text-xs text-muted-foreground">Exact address</span>
                  <p className="font-medium">{l.private.address}</p>
                </div>
                {l.private.hasNameplate && (
                  <div className="grid gap-2 border-t pt-3 text-sm">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IdCard className="size-3.5" aria-hidden /> House nameplate
                    </span>
                    <NameplatePhoto listingId={l.id} />
                    <p className="text-xs text-muted-foreground">
                      Check that this nameplate matches the building when you visit.
                    </p>
                  </div>
                )}
                {l.postedBy && (
                  <p className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
                    <span className="text-xs text-muted-foreground">Posted by</span>
                    <PosterBadge postedBy={l.postedBy} />
                  </p>
                )}
                <MapPicker
                  value={l.private.geo}
                  readOnly
                  className="h-56 overflow-hidden rounded-xl"
                />
                <Button asChild variant="outline">
                  <a href={l.private.googleMapsUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" aria-hidden /> Open in Google Maps
                  </a>
                </Button>
              </>
            ) : (
              <>
                <div className="-mx-5 -mt-5 flex items-center gap-3 border-b bg-accent/60 px-5 py-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
                    <Lock className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h2 className="leading-tight font-semibold">Contact and exact location</h2>
                    <p className="text-xs text-muted-foreground">Locked until you unlock</p>
                  </div>
                </div>
                <p className="text-sm font-medium">Unlocking shows you:</p>
                <ul className="grid gap-2.5 text-sm">
                  <li className="flex items-center gap-2">
                    <Phone className="size-4 text-muted-foreground" aria-hidden /> Owner&apos;s 2
                    phone numbers
                  </li>
                  <li className="flex items-center gap-2">
                    <MessageCircle className="size-4 text-muted-foreground" aria-hidden /> WhatsApp
                    number
                  </li>
                  <li className="flex items-center gap-2">
                    <MapPin className="size-4 text-muted-foreground" aria-hidden /> Exact address
                    and map pin
                  </li>
                  {l.locked?.nameplate && (
                    <li className="flex items-center gap-2">
                      <IdCard className="size-4 text-muted-foreground" aria-hidden /> House
                      nameplate photo
                    </li>
                  )}
                </ul>
                {l.unlockPrice && (
                  <p className="flex items-baseline gap-1.5 border-t pt-4">
                    <span className="text-3xl font-bold tracking-tight">
                      {formatBdt(l.unlockPrice.amountBdt)}
                    </span>
                    <span className="text-sm text-muted-foreground">one-time fee</span>
                  </p>
                )}
                {unlockError && <Alert variant="destructive">{unlockError}</Alert>}
                {l.availability === 'rented' && (
                  <Alert variant="warning">
                    The owner has marked this property as rented, so it can&apos;t be unlocked.
                  </Alert>
                )}
                <Button
                  size="lg"
                  className="w-full"
                  onClick={onUnlock}
                  disabled={unlockMutation.isPending || l.availability === 'rented'}
                >
                  {unlockMutation.isPending ? <Spinner /> : <Unlock aria-hidden />}
                  {unlockMutation.isPending
                    ? 'Unlocking...'
                    : canUsePack
                      ? `Unlock Free (${packLeft} left in ${typeName} plan)`
                      : canUseCredit
                        ? `Unlock with Credit (${formatBdt(price)})`
                        : l.unlockPrice
                          ? `Unlock Contact — ${formatBdt(price)}`
                          : 'Unlock contact details'}
                </Button>
                {isAuthenticated && !isAdmin && !isOwnerAccount && price > 0 && (
                  <p className="text-center text-xs text-muted-foreground">
                    {canUsePack ? (
                      <>No charge: uses 1 unlock from your {typeName} pack.</>
                    ) : hadPackHere ? (
                      <>
                        0 unlocks left in your {typeName} plan, so this is a one-time payment.{' '}
                        <Link
                          to="/subscriptions"
                          className="font-medium text-primary hover:underline"
                        >
                          Buy another pack
                        </Link>
                      </>
                    ) : otherPack && !canUseCredit ? (
                      <>
                        Your {otherPack.categoryLabel} plan doesn’t cover {typeName} listings.{' '}
                        <Link
                          to="/subscriptions"
                          className="font-medium text-primary hover:underline"
                        >
                          See {typeName} packs
                        </Link>
                      </>
                    ) : credit === null ? (
                      <>
                        Looking at several?{' '}
                        <Link
                          to="/subscriptions"
                          className="font-medium text-primary hover:underline"
                        >
                          Save with a {typeName} pack
                        </Link>
                      </>
                    ) : canUseCredit ? (
                      <>
                        Your credit: <strong>৳{credit}</strong>, ৳{credit - price} left after this
                      </>
                    ) : (
                      <>
                        Your credit (৳{credit}) isn’t enough, so this is a one-time payment.{' '}
                        <Link
                          to="/subscriptions"
                          className="font-medium text-primary hover:underline"
                        >
                          See packs
                        </Link>
                      </>
                    )}
                  </p>
                )}
                <ul className="grid gap-1.5 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    One payment unlocks this property for good.
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    {l.postedBy === 'agent'
                      ? 'Posted by an agent or caretaker for the owner.'
                      : 'You deal directly with the owner. No broker.'}
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    Never pay the owner before visiting.
                  </li>
                </ul>
              </>
            )}
          </aside>
          <VisitRequestCard listing={l} />
          {!user?.roles?.includes('admin') && <ReportListingCard listing={l} />}
        </div>
      </div>

      <SafetyChecklistDialog
        open={checklistOpen}
        onClose={() => setChecklistOpen(false)}
        onConfirm={() => unlockMutation.mutate()}
        pending={unlockMutation.isPending}
        priceLabel={
          canUsePack
            ? `free, ${typeName} pack`
            : canUseCredit
              ? `${formatBdt(price)} credit`
              : l.unlockPrice
                ? formatBdt(price)
                : ''
        }
        postedBy={l.postedBy}
      />

      <RelatedListings
        subcategoryKey={l.subcategory.key}
        excludeId={l.id}
        subcategoryName={t(l.subcategory.name)}
      />
    </div>
  );
}
