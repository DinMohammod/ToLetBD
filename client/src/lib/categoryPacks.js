import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Packs on sale, grouped by category (public). */
export const usePackPlans = () =>
  useQuery({
    queryKey: ['pack-plans'],
    queryFn: () => api('/user/subscriptions/plans'),
    staleTime: 5 * 60 * 1000,
  });

/** The signed-in user's packs, unlocks and totals. */
export const useUserDashboard = (enabled = true) =>
  useQuery({ queryKey: ['user-dashboard'], queryFn: () => api('/user/dashboard'), enabled });

export const PACK_STATUS_BADGE = { active: 'free', exhausted: 'locked', expired: 'outline' };
