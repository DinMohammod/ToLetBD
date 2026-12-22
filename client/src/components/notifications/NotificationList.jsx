import { CalendarCheck, Flag, Inbox } from 'lucide-react';
import { useNavigate } from 'react-router';
import { timeAgo } from '@/lib/formatters';
import { translateText, msg } from '@/i18n';
import { useMarkRead } from '@/lib/notifications';
import { scrollToLinkHash } from '@/lib/scroll';
import { cn } from '@/lib/utils';

const ICONS = { complaint_update: Flag, visit_update: CalendarCheck, visit_request: CalendarCheck };

/**
 * Notifications as a list of buttons. Clicking one marks it read and opens its page.
 * Unread ones have a tinted background, a dot and bold title.
 */
export function NotificationList({ items, onNavigate, compact = false }) {
  const navigate = useNavigate();
  const markRead = useMarkRead();

  const open = (n) => {
    if (!n.isRead) markRead.mutate(n.id);
    onNavigate?.();
    if (!n.link) return;
    navigate(n.link);
    scrollToLinkHash(n.link);
  };

  return (
    <ul className="grid gap-1">
      {items.map((n) => {
        const Icon = ICONS[n.type] ?? Inbox;
        return (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => open(n)}
              className={cn(
                'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none',
                !n.isRead && 'bg-accent/60',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                  n.isRead ? 'bg-secondary text-muted-foreground' : 'bg-primary/10 text-primary',
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-center gap-2">
                  <span
                    className={cn('truncate text-sm', n.isRead ? 'font-medium' : 'font-semibold')}
                  >
                    {translateText(n.title)}
                  </span>
                  {!n.isRead && (
                    <span
                      className="size-2 shrink-0 rounded-full bg-primary"
                      aria-label={msg('Unread')}
                    />
                  )}
                </span>
                {n.message && (
                  <span
                    className={cn(
                      'text-sm text-muted-foreground',
                      compact ? 'line-clamp-2' : 'whitespace-pre-line',
                    )}
                  >
                    {translateText(n.message)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
