import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { t } from '@/lib/catalog';
import { msg } from '@/i18n';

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

/** The pack's property type in the chosen language ("Apartment / Flat" / "অ্যাপার্টমেন্ট / ফ্ল্যাট"). */
export const packTypeLabel = (p) =>
  p?.categoryName ? t(p.categoryName) : (p?.categoryLabel ?? null);

/** The pack's name; the default "<Type> Pack" names follow the chosen language, custom names don't. */
export function packName(p) {
  if (!p) return '';
  const isDefault = p.categoryName?.en && p.name === `${p.categoryName.en} Pack`;
  return isDefault ? msg('{category} Pack', { category: t(p.categoryName) }) : p.name;
}
