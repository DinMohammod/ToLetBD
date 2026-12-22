import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { AVAILABILITY_BADGE, availabilityLabel } from '@/lib/listings';
import { LoadingState } from '@/components/ui/feedback';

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
        ['Published listings', s.publishedListings],
        ['Total views', s.totalViews],
        ['Unlocks', s.totalUnlocks],
        ['Visit requests', s.totalVisits],
        ['Saved', s.totalSaves],
      ]
    : [];

  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Listing analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Views, unlocks, visit requests and bookmarks across your listings. Your own views are not
          counted.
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
          You have not added any listings yet.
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
                <Badge variant={STATUS_BADGE[l.status] ?? 'outline'}>
                  {l.status.replace('_', ' ')}
                </Badge>
              </div>
              <div>
                <Badge variant={AVAILABILITY_BADGE[l.availability]}>
                  {availabilityLabel(l.availability)}
                </Badge>
              </div>
              <dl className="grid grid-cols-4 gap-2 border-t pt-2 text-center text-xs">
                <div>
                  <dt className="text-muted-foreground">Views</dt>
                  <dd className="font-semibold">{l.views}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Unlocks</dt>
                  <dd className="font-semibold">{l.unlocks}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Visits</dt>
                  <dd className="font-semibold">{l.visits}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Saves</dt>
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
                <th className="px-4 py-3 font-medium">Listing</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Availability</th>
                <th className="px-4 py-3 text-right font-medium">Views</th>
                <th className="px-4 py-3 text-right font-medium">Unlocks</th>
                <th className="px-4 py-3 text-right font-medium">Visits</th>
                <th className="px-4 py-3 text-right font-medium">Saves</th>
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
                      {l.status.replace('_', ' ')}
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
