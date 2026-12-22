import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { NotificationList } from '@/components/notifications/NotificationList';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { useMarkAllRead, useNotifications } from '@/lib/notifications';

const PAGE_SIZE = 20;

/** All of the signed-in user's notifications, newest first. */
export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, isFetching } = useNotifications({ page, limit: PAGE_SIZE });
  const markAll = useMarkAllRead();
  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6">
      <PageHeader
        title="Notifications"
        description="Updates on your complaints and visit requests."
        actions={
          data?.unreadCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
            >
              <CheckCheck className="size-4" aria-hidden />
              {markAll.isPending ? 'Marking...' : 'Mark all as read'}
            </Button>
          ) : null
        }
      />

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {markAll.error && <Alert variant="destructive">{markAll.error.message}</Alert>}
      {isLoading && <LoadingState />}

      {data && items.length === 0 && (
        <EmptyState icon={Bell} title="No notifications yet">
          When an admin updates your complaint or an owner answers your visit request, you&apos;ll
          see it here.
        </EmptyState>
      )}

      {items.length > 0 && (
        <section className="rounded-2xl border bg-card p-1.5 shadow-soft">
          {data.unreadCount > 0 && (
            <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
              {data.unreadCount} unread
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
            Newer
          </Button>
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages || isFetching}
            onClick={() => setPage((p) => p + 1)}
          >
            Older
          </Button>
        </div>
      )}
    </div>
  );
}
