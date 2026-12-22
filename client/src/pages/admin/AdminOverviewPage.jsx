import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  Building2,
  ChevronRight,
  ClipboardCheck,
  Flag,
  Unlock,
  Users,
  Wallet,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/dashboard';
import { api } from '@/lib/api';
import { AdminNav } from './AdminNav';
import { EmptyState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { formatDateTime, formatPrice } from '@/lib/formatters';
import { msg } from '@/i18n';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "3 document reviews · 1 other request": what makes up the Pending verifications total. */
function verificationDetail(b) {
  if (!b || b.documents + b.requests === 0) return null;
  return [
    b.documents > 0 && plural(b.documents, msg('document review'), msg('document reviews')),
    b.requests > 0 && plural(b.requests, msg('other request'), msg('other requests')),
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function AdminOverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api('/admin/overview'),
  });

  const queues = data
    ? [
        {
          label: msg('Pending listing reviews'),
          count: data.listings.pendingReview,
          to: '/admin/listings',
          icon: ClipboardCheck,
        },
        {
          label: msg('Pending verifications'),
          count: data.moderation.pendingVerifications,
          detail: verificationDetail(data.moderation.pendingVerificationBreakdown),
          to: '/admin/verifications',
          icon: BadgeCheck,
        },
        {
          label: msg('Open complaints'),
          count: data.moderation.openComplaints,
          to: '/admin/complaints',
          icon: Flag,
        },
      ]
    : [];

  return (
    <div className="grid gap-6 sm:gap-8">
      <AdminNav />
      <PageHeader
        title={msg('Admin overview')}
        description={msg('Platform metrics, moderation queues, and recent audited actions.')}
      />

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            <StatCard
              label={msg('Total users')}
              icon={Users}
              value={data.users.total}
              hint={msg('{owners} owners · {agents} agents · {suspended} suspended', {
                owners: data.users.owners,
                agents: data.users.agents,
                suspended: data.users.suspended,
              })}
            />
            <StatCard
              label={msg('Published listings')}
              icon={Building2}
              tone="info"
              value={data.listings.published}
              hint={msg('{available} available · {rented} rented', {
                available: data.listings.available,
                rented: data.listings.rented,
              })}
            />
            <StatCard
              label={msg('Total revenue')}
              icon={Wallet}
              tone="success"
              value={formatPrice(data.revenue.totalRevenueBdt)}
              hint={msg('{paidPayments} paid payments', {
                paidPayments: data.revenue.paidPayments,
              })}
            />
            <StatCard
              label={msg('Total unlocks')}
              icon={Unlock}
              tone="warning"
              value={data.revenue.totalUnlocks}
              hint={msg('{pendingVisits} pending visits', {
                pendingVisits: data.moderation.pendingVisits,
              })}
            />
          </div>

          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">{msg('Moderation queues')}</h2>
            <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
              {queues.map((q) => (
                <Link
                  key={q.label}
                  to={q.to}
                  className="group flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-lift"
                >
                  <span
                    className={
                      q.count > 0
                        ? 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-[oklch(0.5_0.12_60)]'
                        : 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground'
                    }
                  >
                    <q.icon className="size-5" aria-hidden />
                  </span>
                  <div className="grid flex-1 gap-0.5">
                    <span className="text-sm text-muted-foreground">{q.label}</span>
                    <span className="text-2xl font-bold tabular-nums">{q.count}</span>
                    {q.detail && <span className="text-xs text-muted-foreground">{q.detail}</span>}
                  </div>
                  <ChevronRight
                    className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </Link>
              ))}
            </div>
          </section>

          <section className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{msg('Recent audit activity')}</h2>
              <Link to="/admin/audit" className="text-sm font-medium text-primary hover:underline">
                {msg('View all')}
              </Link>
            </div>
            {data.recentAudit.length === 0 ? (
              <EmptyState title={msg('No audit entries yet')}>
                {msg('Sensitive actions will show up here as people use the platform.')}
              </EmptyState>
            ) : (
              <ul className="divide-y overflow-hidden rounded-2xl border bg-card text-sm shadow-soft">
                {data.recentAudit.map((entry) => (
                  <li
                    key={entry._id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-secondary/40"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-medium">{entry.actorName}</span>
                      <Badge variant="secondary">{entry.action}</Badge>
                      {entry.targetType && (
                        <span className="text-xs text-muted-foreground">{entry.targetType}</span>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(entry.createdAt, { year: false })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
