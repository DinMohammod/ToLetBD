import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** The signed-in user's plan, credit and credit history. */
export const useMySubscription = (enabled = true) =>
  useQuery({
    queryKey: ['my-subscription'],
    queryFn: () => api('/subscriptions/me'),
    enabled,
  });

/** Plans, unlock prices, features and rules (public). */
export const usePlans = () =>
  useQuery({
    queryKey: ['subscription-plans'],
    queryFn: () => api('/subscriptions/plans'),
    staleTime: 5 * 60 * 1000,
  });
