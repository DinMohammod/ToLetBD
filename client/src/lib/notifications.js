import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/auth/context';
import { api } from '@/lib/api';

/** Every query in the inbox starts with this key, so one invalidation refreshes bell and page. */
const KEY = ['notifications'];

/** Unread count for the navbar bell; refreshed every minute and when the tab regains focus. */
export function useUnreadCount() {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [...KEY, 'unread'],
    queryFn: () => api('/notifications/unread-count'),
    select: (d) => d.unreadCount,
    enabled: isAuthenticated,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useNotifications({ limit = 20, page = 1, enabled = true } = {}) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [...KEY, 'list', page, limit],
    queryFn: () => api(`/notifications?page=${page}&limit=${limit}`),
    enabled: isAuthenticated && enabled,
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'PATCH' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function timeAgo(iso, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(iso).toLocaleDateString('en-GB');
}
