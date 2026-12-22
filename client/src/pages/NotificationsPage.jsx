import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { NotificationList } from '@/components/notifications/NotificationList';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { useI18n } from '@/i18n';
import { useMarkAllRead, useNotifications } from '@/lib/notifications';

const PAGE_SIZE = 20;

/** All of the signed-in user's notifications, newest first. */
export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, isFetching } = useNotifications({ page, limit: PAGE_SIZE });
  const markAll = useMarkAllRead();
  const { t } = useI18n();
  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6">
      <PageHeader
        title={t('notifications.title')}
        description={t('notifications.description')}
        actions={
          data?.unreadCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
            >
              <CheckCheck className="size-4" aria-hidden />
              {markAll.isPending ? t('notifications.marking') : t('notifications.markAll')}
            </Button>
          ) : null
        }
      />

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {markAll.error && <Alert variant="destructive">{markAll.error.message}</Alert>}
      {isLoading && <LoadingState />}

      {data && items.length === 0 && (
        <EmptyState icon={Bell} title={t('notifications.emptyTitle')}>
          {t('notifications.emptyLong')}
        </EmptyState>
      )}

      {items.length > 0 && (
        <section className="rounded-2xl border bg-card p-1.5 shadow-soft">
          {data.unreadCount > 0 && (
            <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
              {t('notifications.unread', { count: data.unreadCount })}
            </p>
          )}
          <NotificationList items={items} />
        </section>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || isFetching}
            onClick={() => setPage((p) => p - 1)}
          >
            {t('notifications.newer')}
          </Button>
          <span className="text-muted-foreground">{t('common.pageOf', { page, pages })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages || isFetching}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('notifications.older')}
          </Button>
        </div>
      )}
    </div>
  );
}
