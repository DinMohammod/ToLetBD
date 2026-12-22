import { useState } from 'react';
import { Link } from 'react-router';
import { Bath, BedDouble, Camera, ImageOff, MapPin, Ruler, Sparkles } from 'lucide-react';
import { PosterBadge, TierBadge, VerifiedPill } from '@/components/trust/TrustBadges';
import { useI18n, msg } from '@/i18n';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/feedback';
import { priceUnitLabel, t } from '@/lib/catalog';
import { AVAILABILITY_BADGE, availabilityLabel, placeName } from '@/lib/listings';
import { formatBdt, formatNumber } from '@/lib/formatters';

/** Rent as a bold BDT amount with a quieter unit: "৳15,000 / per month". */
export function RentPrice({ rent, className = '' }) {
  const { t: tx } = useI18n();
  if (!rent?.amount)
    return (
      <p className={`font-semibold text-muted-foreground ${className}`}>
        {tx('common.rentNotSet')}
      </p>
    );
  return (
    <p className={`flex items-baseline gap-1 ${className}`}>
      <span className="text-lg font-bold tracking-tight text-foreground">
        {formatBdt(rent.amount)}
      </span>
      <span className="text-sm text-muted-foreground">{priceUnitLabel(rent.unit)}</span>
    </p>
  );
}

/** Bedrooms, bathrooms and size, for the listing types that have them. */
function CardSpecs({ specs }) {
  const { t: tx } = useI18n();
  if (!specs) return null;
  const items = [
    specs.bedrooms !== undefined && {
      icon: BedDouble,
      text: `${specs.bedrooms} ${tx(specs.bedrooms === 1 ? 'card.bed' : 'card.beds')}`,
      label: `${specs.bedrooms} ${specs.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`,
    },
    specs.bathrooms !== undefined && {
      icon: Bath,
      text: `${specs.bathrooms} ${tx(specs.bathrooms === 1 ? 'card.bath' : 'card.baths')}`,
      label: `${specs.bathrooms} ${specs.bathrooms === 1 ? 'bathroom' : 'bathrooms'}`,
    },
    specs.sizeSqft !== undefined && {
      icon: Ruler,
      text: `${formatNumber(specs.sizeSqft)} ${tx('card.sqft')}`,
      label: msg('{number} square feet', { number: formatNumber(specs.sizeSqft) }),
    },
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground/80">
      {items.map(({ icon: Icon, text, label }) => (
        <li key={label} className="flex items-center gap-1.5" aria-label={label}>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span aria-hidden>{text}</span>
        </li>
      ))}
    </ul>
  );
}

/** A listing in a grid: cover photo, rent, place. Shows only public information. */
export function ListingCard({ listing, to = `/listings/${listing.id}`, children }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const { t: tx } = useI18n();
  const coverSrc = listing.cover?.thumbUrl;
  const showImage = Boolean(coverSrc && failedSrc !== coverSrc);

  return (
    <article className="group/card flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-soft transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift">
      <Link to={to} className="group flex flex-1 flex-col focus-visible:rounded-2xl">
        <div className="relative aspect-[4/3] overflow-hidden bg-muted">
          {showImage ? (
            <img
              src={coverSrc}
              alt=""
              loading="lazy"
              onError={() => setFailedSrc(coverSrc)}
              className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground">
              <ImageOff className="size-7" aria-hidden />
              <span className="text-xs">{tx('common.noPhoto')}</span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/25 to-transparent" />
          {listing.availability && (
            <Badge
              variant={AVAILABILITY_BADGE[listing.availability]}
              className={`absolute top-3 left-3 shadow-soft ${listing.availability === 'available' ? '' : 'bg-card'}`}
            >
              {availabilityLabel(listing.availability)}
            </Badge>
          )}
          {listing.featured && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground shadow-soft">
              <Sparkles className="size-3" aria-hidden /> {tx('card.featured')}
            </span>
          )}
          <VerifiedPill tier={listing.verificationTier} className="absolute top-3 right-3" />
          {listing.photoCount > 1 && (
            <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
              <Camera className="size-3" aria-hidden />
              {listing.photoCount}
              <span className="sr-only"> {tx('card.photos')}</span>
            </span>
          )}
        </div>
        <div className="grid flex-1 content-start gap-1.5 p-4">
          <RentPrice rent={listing.rent} />
          <h3 className="line-clamp-2 leading-snug font-medium transition-colors duration-150 group-hover:text-primary">
            {listing.title || tx('common.untitled')}
          </h3>
          {listing.location?.length > 0 && (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-1">{placeName(listing.location)}</span>
            </p>
          )}
          <CardSpecs specs={listing.specs} />
          {(listing.subcategory?.name || listing.postedBy || listing.verificationTier) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t pt-2.5">
              {listing.subcategory?.name && (
                <span className="inline-flex rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  {t(listing.subcategory.name)}
                </span>
              )}
              <PosterBadge postedBy={listing.postedBy} />
              {listing.verificationTier === 'unverified' && <TierBadge tier="unverified" />}
            </div>
          )}
        </div>
      </Link>
      {children}
    </article>
  );
}

/** Placeholder card shown while listings load. */
export function ListingCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-soft" aria-hidden>
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="grid gap-2.5 p-4">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="mt-2 h-5 w-20" />
      </div>
    </div>
  );
}

export function ListingGrid({ children }) {
  return (
    <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
      {children}
    </div>
  );
}
