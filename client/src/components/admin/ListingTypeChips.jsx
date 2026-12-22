import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { msg } from '@/i18n';

/**
 * An owner's listings split by property type, e.g. "Apartment / Flat 3 · Shop 1". Admin pages only.
 * With ownerId each chip opens that owner's listings.
 */
export function ListingTypeChips({ listings, ownerId, className, empty = 'No listings yet' }) {
  if (!listings?.byType?.length)
    return <span className={cn('text-xs text-muted-foreground', className)}>{empty}</span>;
  const cls =
    'inline-flex items-center gap-1 rounded-full border bg-secondary px-2 py-0.5 text-xs text-secondary-foreground';
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)}>
      {listings.byType.map((t) => {
        const body = (
          <>
            <span>{t.name}</span>
            <span className="rounded-full bg-card px-1.5 font-semibold text-foreground">
              {t.total}
            </span>
            {t.live !== t.total && (
              <span className="text-muted-foreground">
                {msg('({live} live)', { live: t.live })}
              </span>
            )}
          </>
        );
        return (
          <li key={t.key}>
            {ownerId ? (
              <Link
                to={`/admin/listings?owner=${ownerId}&status=all`}
                className={cn(cls, 'transition-colors hover:border-primary/40 hover:text-primary')}
              >
                {body}
              </Link>
            ) : (
              <span className={cls}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
