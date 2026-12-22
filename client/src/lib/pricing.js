import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function usePublicPricing() {
  return useQuery({
    queryKey: ['pricing'],
    queryFn: () => api('/pricing', { auth: false }),
    staleTime: 60_000,
    select: (data) => new Map(data.items.map((item) => [item.subcategoryKey, item])),
  });
}
