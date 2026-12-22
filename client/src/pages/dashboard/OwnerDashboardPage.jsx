import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  Crown,
  BarChart3,
  Bell,
  CalendarCheck,
  Bookmark,
  ClipboardList,
  Eye,
  Flag,
  Home,
  Plus,
  Unlock,
  Layers,
  CheckCircle2,
  Clock,
  FilePen,
} from 'lucide-react';
import { AVAILABILITY_VALUES } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { OwnerEligibilityBanner } from '@/components/owner/OwnerEligibilityBanner';
import { ActionTile, StatCard } from '@/components/ui/dashboard';
import { LoadingState, PageHeader } from '@/components/ui/feedback';
import { NativeSelect } from '@/components/ui/select';
import { useAuth } from '@/auth/context';
import { api } from '@/lib/api';
import { useOwnerPlanLabel } from '@/lib/ownerPlans';
import {
  AVAILABILITY_BADGE,
  STATUS_BADGE,
  availabilityLabel,
  formatRent,
  placeName,
  statusLabel,
} from '@/lib/listings';
import { msg } from '@/i18n';

// Quick answers to the 2-hour "still available?" check. Under discussion stays as a quieter third option.
const CHECKIN_ACTIONS = [
  { value: 'available', label: msg('Still available'), variant: 'default' },
  { value: 'rented', label: msg('Already rented'), variant: 'outline' },
  { value: 'under_discussion', label: msg('Under discussion'), variant: 'ghost' },
];

function AvailabilityCheckins() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['owner-notifications'],
    queryFn: () => api('/owner/notifications'),
  });

  const answer = useMutation({
    mutationFn: ({ id, availability }) =>
      api(`/owner/notifications/${id}/answer`, { method: 'POST', body: { availability } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['owner-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['my-listings'] });
    },
  });

  const dismiss = useMutation({
    mutationFn: (id) => api(`/owner/notifications/${id}/dismiss`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['owner-notifications'] }),
  });

  const pending = (data?.items ?? []).filter((n) => n.status === 'pending');
  if (!pending.length) return null;

  return (
    <section
      aria-labelledby="availability-checkins"
      className="grid gap-3 rounded-2xl border border-warning/40 bg-warning/5 p-4 shadow-soft sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="availability-checkins" className="flex items-center gap-2 font-semibold">
          <Bell className="size-4" aria-hidden /> {msg('Availability check-ins')}
        </h2>
        <Badge variant="locked">{msg('{length} pending', { length: pending.length })}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        {msg(
          'Renters unlocked these listings 2 hours ago. Is each one still available? "Already rented" takes the listing out of search right away.',
        )}
      </p>
      <ul className="grid gap-3">
        {pending.map((n) => (
          <li key={n.id} className="grid gap-3 rounded-2xl border bg-card shadow-soft p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="mb-0.5 text-xs font-medium text-muted-foreground">
                  {msg('Is this still available?')}
                </p>
                {n.listing ? (
                  <Link
                    to={`/owner/listings/${n.listing.id}/edit`}
                    className="font-medium text-primary hover:underline"
                  >
                    {n.listing.title}
                  </Link>
                ) : (
                  <span className="font-medium">{msg('Listing')}</span>
                )}
                {n.listing?.location?.length > 0 && (
                  <p className="text-xs text-muted-foreground">{placeName(n.listing.location)}</p>
                )}
              </div>
              {n.isReminder && <Badge variant="locked">{msg('Reminder')}</Badge>}
            </div>
            <div className="flex flex-wrap gap-2">
              {CHECKIN_ACTIONS.map((a) => (
                <Button
                  key={a.value}
                  size="sm"
                  variant={a.variant}
                  disabled={answer.isPending || dismiss.isPending}
                  onClick={() => answer.mutate({ id: n.id, availability: a.value })}
                >
                  {a.label}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                disabled={answer.isPending || dismiss.isPending}
                onClick={() => dismiss.mutate(n.id)}
              >
                {msg('Dismiss')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const STATUS_FEEDBACK = {
  available: msg('now visible in public search.'),
  under_discussion: msg('marked Under Discussion (still visible to renters).'),
  rented: msg('hidden from public search.'),
};

function MyPropertiesSection() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const showNotice = (next) => {
    clearTimeout(timerRef.current);
    setNotice(next);
    timerRef.current = setTimeout(() => setNotice(null), 4000);
  };

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['my-listings'],
    queryFn: () => api('/owner/listings'),
    select: (d) => d.items,
  });

  const updateAvailability = useMutation({
    mutationFn: ({ id, availability }) =>
      api(`/owner/listings/${id}/availability`, {
        method: 'PATCH',
        body: { availability },
      }),
    onSuccess: (_res, { title, availability }) => {
      queryClient.invalidateQueries({ queryKey: ['my-listings'] });
      queryClient.invalidateQueries({ queryKey: ['owner-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['owner-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['listings'] });
      showNotice({
        ok: true,
        text: msg('Updated "{title}" to {availabilityLabel} — {value}', {
          title,
          availabilityLabel: availabilityLabel(availability),
          value: STATUS_FEEDBACK[availability] ?? '',
        }),
      });
    },
    onError: (err) => showNotice({ ok: false, text: err.message }),
  });

  return (
    <section aria-labelledby="owner-properties" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="owner-properties" className="text-lg font-semibold">
          {msg('My properties')}
        </h2>
        <Link to="/owner/listings" className="text-sm font-medium text-primary hover:underline">
          {msg('Manage all')}
        </Link>
      </div>
      {notice && (
        <Alert variant={notice.ok ? 'success' : 'destructive'} role="status">
          {notice.text}
        </Alert>
      )}
      {isLoading && <LoadingState className="justify-start py-4" />}
      {!isLoading && items.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed bg-card/60 p-5 text-sm text-muted-foreground">
          <span>{msg('You have not added any properties yet.')}</span>
          <Button asChild size="sm">
            <Link to="/owner/listings/new">
              <Plus aria-hidden /> {msg('Add a listing')}
            </Link>
          </Button>
        </div>
      )}
      {items.length > 0 && (
        <ul className="grid gap-3">
          {items.slice(0, 6).map((l) => (
            <li
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-sm shadow-soft"
            >
              <div className="min-w-0 flex-1">
                <Link
                  to={`/owner/listings/${l.id}/edit`}
                  className="font-semibold text-primary hover:underline"
                >
                  {l.title || msg('Untitled listing')}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {formatRent(l.rent)}
                  {l.location?.length ? ` · ${placeName(l.location)}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge variant={STATUS_BADGE[l.status]}>{statusLabel(l.status)}</Badge>
                  {l.status === 'published' && (
                    <Badge variant={AVAILABILITY_BADGE[l.availability]}>
                      {availabilityLabel(l.availability)}
                    </Badge>
                  )}
                </div>
              </div>
              {l.status === 'published' ? (
                <div className="flex shrink-0 items-center gap-2">
                  <label htmlFor={`dash-av-${l.id}`} className="sr-only">
                    {msg('Availability for')} {l.title || 'listing'}
                  </label>
                  <NativeSelect
                    id={`dash-av-${l.id}`}
                    className="h-9 w-44"
                    value={l.availability}
                    disabled={updateAvailability.isPending}
                    onChange={(e) =>
                      updateAvailability.mutate({
                        id: l.id,
                        title: l.title || msg('Untitled listing'),
                        availability: e.target.value,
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
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link to={`/owner/listings/${l.id}/edit`}>
                    {l.status === 'draft' || l.status === 'rejected'
                      ? msg('Continue')
                      : msg('Edit')}
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function OwnerDashboardPage() {
  const isAdmin = Boolean(useAuth().user?.roles?.includes('admin'));
  const planLabel = useOwnerPlanLabel();
  const { data: analytics, isLoading } = useQuery({
    queryKey: ['owner-analytics'],
    queryFn: () => api('/owner/analytics'),
  });
  const s = analytics?.summary;
  const stat = (v) => v ?? 0;

  return (
    <div className="grid gap-6 sm:gap-8">
      <PageHeader
        title={msg('Owner dashboard')}
        description={msg('Manage your listings, visit requests and verification in one place.')}
        actions={
          <Button asChild>
            <Link to="/owner/listings/new">
              <Plus aria-hidden /> {msg('Add a listing')}
            </Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label={msg('Published')}
          icon={Home}
          value={stat(s?.publishedListings)}
          loading={isLoading}
        />
        <StatCard
          label={msg('Views')}
          icon={Eye}
          tone="info"
          value={stat(s?.totalViews)}
          loading={isLoading}
        />
        <StatCard
          label={msg('Unlocks')}
          icon={Unlock}
          tone="success"
          value={stat(s?.totalUnlocks)}
          loading={isLoading}
        />
        <StatCard
          label={msg('Saved')}
          icon={Bookmark}
          tone="warning"
          value={stat(s?.totalSaves)}
          loading={isLoading}
        />
      </div>
      <section aria-labelledby="my-listing-counts" className="grid gap-3">
        <h2 id="my-listing-counts" className="text-sm font-semibold text-muted-foreground">
          {msg('Your listings (only you and our admins see these numbers)')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard
            label={msg('Total')}
            icon={Layers}
            value={stat(s?.totalListings)}
            loading={isLoading}
          />
          <StatCard
            label={msg('Active (live)')}
            icon={CheckCircle2}
            tone="success"
            value={stat(s?.publishedListings)}
            loading={isLoading}
          />
          <StatCard
            label={msg('Waiting for review')}
            icon={Clock}
            tone="warning"
            value={stat(s?.pendingReviewListings)}
            loading={isLoading}
          />
          <StatCard
            label={msg('Draft / needs changes')}
            icon={FilePen}
            tone="muted"
            value={s ? stat((s.draftListings ?? 0) + (s.rejectedListings ?? 0)) : undefined}
            hint={s?.archivedListings ? `${s.archivedListings} hidden` : undefined}
            loading={isLoading}
          />
        </div>
      </section>
      <OwnerEligibilityBanner />
      <AvailabilityCheckins />
      <MyPropertiesSection />
      <section aria-labelledby="owner-tools" className="grid gap-3">
        <h2 id="owner-tools" className="text-lg font-semibold">
          {msg('Your tools')}
        </h2>
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          <ActionTile to="/owner/listings" icon={Home} title={msg('My listings')} featured>
            {msg('Add a property, follow its review and mark it rented.')}
          </ActionTile>
          <ActionTile to="/owner/visits" icon={CalendarCheck} title={msg('Visit requests')}>
            {msg('Approve, decline or mark property viewing requests completed.')}
          </ActionTile>
          <ActionTile
            to="/owner/subscription"
            icon={Crown}
            title={msg('{planLabel} & boosts', { planLabel })}
          >
            {msg('See your listing limit, upgrade your plan, or feature a listing at the top.')}
          </ActionTile>
          <ActionTile to="/owner/verification" icon={BadgeCheck} title={msg('Verification')}>
            {msg('Request identity, ownership or site-visit badges for your account and listings.')}
          </ActionTile>
          <ActionTile to="/owner/analytics" icon={BarChart3} title={msg('Listing analytics')}>
            {msg('Track views, unlocks, visit requests and saves per listing.')}
          </ActionTile>
          <ActionTile to="/owner/forms" icon={ClipboardList} title={msg('Listing forms')}>
            {msg('See what each property type asks before you list.')}
          </ActionTile>
          {!isAdmin && (
            <ActionTile to="/complaints" icon={Flag} title={msg('Report / Complaint')}>
              {msg('Submit a support issue or track replies from the admin team.')}
            </ActionTile>
          )}
        </div>
      </section>
    </div>
  );
}
