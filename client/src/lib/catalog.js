import { useQuery } from '@tanstack/react-query';
import {
  BedDouble,
  Briefcase,
  Building,
  Building2,
  Castle,
  Gem,
  Home,
  House,
  Landmark,
  LayoutGrid,
  Megaphone,
  Monitor,
  PartyPopper,
  Presentation,
  Snowflake,
  Store,
  Theater,
  Users,
  UsersRound,
  Utensils,
  Warehouse,
} from 'lucide-react';
import { FIELD_SECTIONS, PRICE_UNITS } from '@pp/shared';
import { api } from '@/lib/api';
import { pickLabel } from '@/i18n';

/** Icon names stored in the catalog, mapped to icon components. Unknown names get a neutral icon. */
const ICONS = {
  home: Home,
  house: House,
  building: Building,
  bed: BedDouble,
  users: Users,
  castle: Castle,
  'users-round': UsersRound,
  briefcase: Briefcase,
  store: Store,
  gem: Gem,
  'building-2': Building2,
  utensils: Utensils,
  warehouse: Warehouse,
  snowflake: Snowflake,
  'party-popper': PartyPopper,
  landmark: Landmark,
  theater: Theater,
  megaphone: Megaphone,
  monitor: Monitor,
  presentation: Presentation,
};
export const iconFor = (name) => ICONS[name] || LayoutGrid;

/**
 * Labels are stored in English and Bangla. The interface is English for now (language default is still
 * an open decision), so this returns English, falling back to Bangla if English is missing.
 */
/** A catalog { en, bn } name in the chosen language (English if Bangla is missing). */
export const t = pickLabel;

export const priceUnitLabel = (unit) => (PRICE_UNITS[unit] ? pickLabel(PRICE_UNITS[unit]) : unit);
export const sectionLabel = (section) =>
  FIELD_SECTIONS[section] ? pickLabel(FIELD_SECTIONS[section]) : section;

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    queryFn: () => api('/catalog', { auth: false }),
    staleTime: 60_000,
    select: (data) => data.categories,
  });
}

export function useSubcategoryForm(key) {
  return useQuery({
    queryKey: ['catalog-form', key],
    queryFn: () => api(`/catalog/${encodeURIComponent(key)}/form`, { auth: false }),
    staleTime: 60_000,
    enabled: Boolean(key),
    retry: (count, err) => err?.status !== 404 && count < 1,
  });
}
