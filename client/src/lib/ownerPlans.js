import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { msg } from '@/i18n';

/** Owner plans, featured add-ons and the rules. */
export const useOwnerPlans = () =>
  useQuery({ queryKey: ['owner-plans'], queryFn: () => api('/owner/subscription/plans') });

/** The signed-in owner's plan, usage, history and boosts. */
export const useMyOwnerPlan = (enabled = true) =>
  useQuery({
    queryKey: ['my-owner-plan'],
    queryFn: () => api('/owner/subscription/me'),
    enabled,
    // Plans start and end on the server (payments, the expiry job): keep the label fresh.
    refetchOnWindowFocus: true,
    refetchInterval: enabled ? 60 * 1000 : false,
  });

/**
 * "My Plan" while the owner has an active paid plan, otherwise "Plan" (Free counts as no plan).
 * Shares the cached plan query, so it changes as soon as a payment or expiry refreshes it.
 */
export function useOwnerPlanLabel(enabled = true) {
  const { data } = useMyOwnerPlan(enabled);
  return data?.cycle ? msg('My Plan') : msg('Plan');
}

/** Opens the checkout a payment start returned (in-app mock page, or the gateway). */
export function goToCheckout(gatewayUrl, navigate) {
  if (!gatewayUrl) return;
  if (gatewayUrl.startsWith(window.location.origin)) {
    const next = new URL(gatewayUrl);
    navigate(`${next.pathname}${next.search}`);
  } else {
    window.location.assign(gatewayUrl);
  }
}
