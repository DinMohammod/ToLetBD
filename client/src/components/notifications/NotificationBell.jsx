import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Spinner } from '@/components/ui/feedback';
import { useMarkAllRead, useNotifications, useUnreadCount } from '@/lib/notifications';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { NotificationList } from './NotificationList';

const RECENT = 8;

/** Navbar bell: unread badge, and a dropdown with the latest notifications. */
export function NotificationBell({ className }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { data: unread = 0 } = useUnreadCount();
  const list = useNotifications({ limit: RECENT, enabled: open });
  const markAll = useMarkAllRead();
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const items = list.data?.items ?? [];
  const badge = unread > 99 ? '99+' : String(unread);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        className={cn(
          'relative flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground',
          open && 'bg-secondary text-foreground',
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          unread > 0 ? t('notifications.bellUnread', { count: unread }) : t('notifications.title')
        }
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[11px] leading-none font-semibold text-white tabular-nums ring-2 ring-background">
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('notifications.title')}
          className="fixed inset-x-4 top-16 z-50 origin-top-right sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-[22rem] animate-in rounded-2xl border bg-popover shadow-lift duration-150 fade-in zoom-in-95"
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <p className="text-sm font-semibold">{t('notifications.title')}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="flex items-center gap-1 rounded-md text-xs font-medium text-primary hover:underline disabled:opacity-60"
              >
                <CheckCheck className="size-3.5" aria-hidden /> {t('notifications.markAll')}
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-1.5">
            {list.isLoading ? (
              <div className="flex justify-center py-8">
                <Spinner className="size-5" />
              </div>
            ) : list.error ? (
              <p className="px-3 py-6 text-center text-sm text-destructive">
                {t('notifications.loadError')}
              </p>
            ) : items.length === 0 ? (
              <div className="grid justify-items-center gap-1 px-3 py-8 text-center">
                <Bell className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">{t('notifications.emptyTitle')}</p>
                <p className="text-xs text-muted-foreground">{t('notifications.emptyShort')}</p>
              </div>
            ) : (
              <NotificationList items={items} compact onNavigate={() => setOpen(false)} />
            )}
          </div>
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t px-4 py-2.5 text-center text-sm font-medium text-primary hover:bg-secondary/60"
          >
            {t('notifications.viewAll')}
          </Link>
        </div>
      )}
    </div>
  );
}
