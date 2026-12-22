import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

const taka = new Intl.NumberFormat('en-IN');

/** Formats a BDT unlock fee, e.g. 50 -> "৳50", 0 -> "Free". */
export const formatBdt = (amount) => (amount === 0 ? 'Free' : `৳${taka.format(amount ?? 0)}`);

export function usePublicPricing() {
  return useQuery({
    queryKey: ['pricing'],
    queryFn: () => api('/pricing', { auth: false }),
    staleTime: 60_000,
    select: (data) => new Map(data.items.map((item) => [item.subcategoryKey, item])),
  });
}
