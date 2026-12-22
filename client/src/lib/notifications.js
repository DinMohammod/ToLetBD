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
