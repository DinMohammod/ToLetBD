import { formatBdt } from '@/lib/formatters';
import { msg } from '@/i18n';

/**
 * Revenue chart series: the validated categorical slots 1-4, in a fixed order that follows the
 * income stream, never its rank (so filtering never repaints a stream).
 */
export const SERIES = [
  {
    field: 'userSingleUnlock',
    source: 'user_unlock',
    label: msg('User single unlocks'),
    color: '#257de0',
  },
  {
    field: 'userSubscription',
    source: 'user_subscription',
    label: msg('User subscriptions'),
    color: '#f47230',
  },
  {
    field: 'ownerSubscription',
    source: 'owner_subscription',
    label: msg('Owner subscriptions'),
    color: '#00b894',
  },
  {
    field: 'featuredAddon',
    source: 'featured_addon',
    label: msg('Featured add-ons'),
    color: '#f2a600',
  },
];

/** Revenue amounts, rounded to whole taka. */
export const taka = (n) => formatBdt(Math.round(n ?? 0));
