import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { AVAILABILITY_BADGE, availabilityLabel, statusLabel } from '@/lib/listings';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

const STATUS_BADGE = {
  draft: 'outline',
  pending_review: 'locked',
  published: 'free',
  rejected: 'danger',
  archived: 'secondary',
};

export default function OwnerAnalyticsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['owner-analytics'],
    queryFn: () => api('/owner/analytics'),
  });

  const s = data?.summary;
  const items = data?.listings ?? [];

  const kpis = s
    ? [
        [msg('Published listings'), s.publishedListings],
        [msg('Total views'), s.totalViews],
        [msg('Unlocks'), s.totalUnlocks],
        [msg('Visit requests'), s.totalVisits],
        [msg('Saved'), s.totalSaves],
      ]
    : [];

  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Listing analytics')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Views, unlocks, visit requests and bookmarks across your listings. Your own views are not counted.',
          )}
        </p>
      </div>

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}

      {s && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {kpis.map(([label, value]) => (
            <Card key={label}>
              <CardHeader className="p-4">
                <CardDescription>{label}</CardDescription>
                <CardTitle className="text-2xl">{value}</CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !error && items.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-8 text-center text-sm text-muted-foreground">
          {msg('You have not added any listings yet.')}
        </p>
      )}

      {/* Phones: one card per listing */}
      {items.length > 0 && (
        <ul className="grid gap-3 md:hidden">
          {items.map((l) => (
            <li
              key={l.id}
              className="grid gap-2 rounded-2xl border bg-card shadow-soft p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <Link
                  to={`/owner/listings/${l.id}/edit`}
                  className="font-medium text-primary hover:underline"
                >
                  {l.title}
                </Link>
                <Badge variant={STATUS_BADGE[l.status] ?? 'outline'}>{statusLabel(l.status)}</Badge>
              </div>
              <div>
                <Badge variant={AVAILABILITY_BADGE[l.availability]}>
                  {availabilityLabel(l.availability)}
                </Badge>
              </div>
              <dl className="grid grid-cols-4 gap-2 border-t pt-2 text-center text-xs">
                <div>
                  <dt className="text-muted-foreground">{msg('Views')}</dt>
                  <dd className="font-semibold">{l.views}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{msg('Unlocks')}</dt>
                  <dd className="font-semibold">{l.unlocks}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{msg('Visits')}</dt>
                  <dd className="font-semibold">{l.visits}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{msg('Saves')}</dt>
                  <dd className="font-semibold">{l.saves}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}

      {/* Tablet and desktop: table */}
      {items.length > 0 && (
        <div className="hidden overflow-x-auto rounded-xl border md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">{msg('Listing')}</th>
                <th className="px-4 py-3 font-medium">{msg('Status')}</th>
                <th className="px-4 py-3 font-medium">{msg('Availability')}</th>
                <th className="px-4 py-3 text-right font-medium">{msg('Views')}</th>
                <th className="px-4 py-3 text-right font-medium">{msg('Unlocks')}</th>
                <th className="px-4 py-3 text-right font-medium">{msg('Visits')}</th>
                <th className="px-4 py-3 text-right font-medium">{msg('Saves')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-4 py-3">
                    <Link
                      to={`/owner/listings/${l.id}/edit`}
                      className="font-medium text-primary hover:underline"
                    >
                      {l.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={STATUS_BADGE[l.status] ?? 'outline'}>
                      {statusLabel(l.status)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={AVAILABILITY_BADGE[l.availability]}>
                      {availabilityLabel(l.availability)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{l.views}</td>
                  <td className="px-4 py-3 text-right font-medium">{l.unlocks}</td>
                  <td className="px-4 py-3 text-right font-medium">{l.visits}</td>
                  <td className="px-4 py-3 text-right font-medium">{l.saves}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
