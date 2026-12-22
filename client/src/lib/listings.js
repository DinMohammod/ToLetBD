import { useQuery } from '@tanstack/react-query';
import { AVAILABILITY_LABELS, LISTING_STATUS_LABELS } from '@pp/shared';
import { api } from '@/lib/api';
import { pickLabel, tr, msg } from '@/i18n';
import { priceUnitLabel, t } from '@/lib/catalog';
import { formatBdt } from '@/lib/formatters';

/** "৳15,000 per month" */
export const formatRent = (rent) =>
  rent?.amount ? `${formatBdt(rent.amount)} ${priceUnitLabel(rent.unit)}` : tr('common.rentNotSet');

export const statusLabel = (s) =>
  LISTING_STATUS_LABELS[s] ? pickLabel(LISTING_STATUS_LABELS[s]) : s;
export const availabilityLabel = (a) =>
  AVAILABILITY_LABELS[a] ? pickLabel(AVAILABILITY_LABELS[a]) : a;

export const STATUS_BADGE = {
  draft: 'secondary',
  pending: 'locked',
  published: 'free',
  rejected: 'danger',
  archived: 'outline',
};
export const AVAILABILITY_BADGE = {
  available: 'available',
  under_discussion: 'locked',
  rented: 'secondary',
};

/** "Kandirpar, Cumilla Adarsha Sadar, Cumilla": most specific first, without the division. */
export const placeName = (location = []) =>
  location
    .slice(1)
    .reverse()
    .map((l) => t(l.name))
    .join(', ');

export const MISSING_LABELS = {
  basics: msg('Title, rent and details'),
  location: msg('Area'),
  photos: msg('At least one photo'),
  contact: msg('Contact numbers, address and map pin'),
};

export function useLocations(parent, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['locations', parent ?? ''],
    queryFn: () =>
      api(`/locations${parent ? `?parent=${encodeURIComponent(parent)}` : ''}`, { auth: false }),
    select: (d) => d.items,
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useMyListing(id) {
  return useQuery({
    queryKey: ['my-listing', id],
    queryFn: () => api(`/owner/listings/${id}`),
    select: (d) => d.listing,
    enabled: Boolean(id),
  });
}

export function usePublicListings(params) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return useQuery({
    queryKey: ['listings', qs],
    queryFn: () => api(`/listings${qs ? `?${qs}` : ''}`, { auth: false }),
  });
}

const clip = (s, max) => {
  const text = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

/**
 * Page meta for a listing: public information only (title, area, rent, type, first photo),
 * never the contact details or exact address.
 */
export function listingMeta(l) {
  const place = l.location?.length ? placeName(l.location) : '';
  const facts = [formatRent(l.rent), l.subcategory?.name && t(l.subcategory.name), place]
    .filter(Boolean)
    .join(' · ');
  return {
    title: place ? `${l.title} – ${place}` : l.title,
    description: clip(`${facts}. ${l.description ?? ''}`, 160),
    image: l.photos?.[0]?.url,
    url: `/listings/${l.id}`,
    type: 'article',
  };
}
