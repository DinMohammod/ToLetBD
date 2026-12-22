import { useQuery } from '@tanstack/react-query';
import { AVAILABILITY_LABELS, LISTING_STATUS_LABELS } from '@pp/shared';
import { api } from '@/lib/api';
import { priceUnitLabel, t } from '@/lib/catalog';

const taka = new Intl.NumberFormat('en-IN');

/** "৳15,000 per month" */
export const formatRent = (rent) =>
  rent?.amount ? `৳${taka.format(rent.amount)} ${priceUnitLabel(rent.unit)}` : 'Rent not set';

export const statusLabel = (s) => LISTING_STATUS_LABELS[s]?.en ?? s;
export const availabilityLabel = (a) => AVAILABILITY_LABELS[a]?.en ?? a;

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
  basics: 'Title, rent and details',
  location: 'Area',
  photos: 'At least one photo',
  contact: 'Contact numbers, address and map pin',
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
