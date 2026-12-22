/**
 * Revenue chart series: the validated categorical slots 1-4, in a fixed order that follows the
 * income stream, never its rank (so filtering never repaints a stream).
 */
export const SERIES = [
  {
    field: 'userSingleUnlock',
    source: 'user_unlock',
    label: 'User single unlocks',
    color: '#257de0',
  },
  {
    field: 'userSubscription',
    source: 'user_subscription',
    label: 'User subscriptions',
    color: '#f47230',
  },
  {
    field: 'ownerSubscription',
    source: 'owner_subscription',
    label: 'Owner subscriptions',
    color: '#00b894',
  },
  { field: 'featuredAddon', source: 'featured_addon', label: 'Featured add-ons', color: '#f2a600' },
];

export const taka = (n) => `৳${Math.round(n ?? 0).toLocaleString('en-IN')}`;
