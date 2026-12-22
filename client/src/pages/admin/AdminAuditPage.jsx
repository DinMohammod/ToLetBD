import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { formatDateTime } from '@/lib/formatters';
import { msg } from '@/i18n';

const shortId = (id) => (id ? String(id).slice(-6) : '');

function summarizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return '';
  const entries = Object.entries(meta).filter(([, v]) => v !== undefined && v !== null);
  if (!entries.length) return '';
  return entries
    .map(
      ([k, v]) =>
        `${k}: ${Array.isArray(v) ? v.join(',') : typeof v === 'object' ? JSON.stringify(v) : v}`,
    )
    .join(' · ');
}

export default function AdminAuditPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({
    page: String(page),
    limit: '25',
    ...(action.trim() ? { action: action.trim() } : {}),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-audit', page, action],
    queryFn: () => api(`/admin/audit-logs?${params}`),
  });

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const empty = !isLoading && data?.items.length === 0;

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Audit logs')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Append-only record of sign-ins, moderation decisions, pricing updates, and admin actions.',
          )}
        </p>
      </div>

      <Input
        type="search"
        placeholder={msg('Filter by exact action (e.g. admin.user_roles_changed)')}
        value={action}
        onChange={(e) => {
          setAction(e.target.value);
          setPage(1);
        }}
        className="w-full sm:max-w-md"
        aria-label={msg('Filter by action')}
      />

      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}
      {empty && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-8 text-center text-sm text-muted-foreground">
          {msg('No audit entries found.')}
        </p>
      )}

      {/* Phones: cards */}
      <ul className="grid gap-3 md:hidden">
        {data?.items.map((entry) => (
          <li
            key={entry._id}
            className="grid gap-1.5 rounded-2xl border bg-card shadow-soft p-4 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{entry.actorName}</span>
              <Badge variant="secondary">{entry.action}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatDateTime(entry.createdAt)}
              {entry.targetType
                ? ` · ${entry.targetType}${entry.targetId ? ` #${shortId(entry.targetId)}` : ''}`
                : ''}
            </p>
            {summarizeMeta(entry.meta) && (
              <p className="text-xs text-muted-foreground break-words">
                {summarizeMeta(entry.meta)}
              </p>
            )}
          </li>
        ))}
      </ul>

      {/* Tablet and desktop: table */}
      {!!data?.items.length && (
        <div className="hidden overflow-x-auto rounded-xl border md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">{msg('Time')}</th>
                <th className="px-4 py-3 font-medium">{msg('Actor')}</th>
                <th className="px-4 py-3 font-medium">{msg('Action')}</th>
                <th className="px-4 py-3 font-medium">{msg('Target')}</th>
                <th className="px-4 py-3 font-medium">{msg('Details')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((entry) => (
                <tr key={entry._id} className="border-t">
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-medium">{entry.actorName}</td>
                  <td className="px-4 py-3">
                    <Badge variant="secondary">{entry.action}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                    {entry.targetType
                      ? `${entry.targetType}${entry.targetId ? ` #${shortId(entry.targetId)}` : ''}`
                      : '—'}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground break-words">
                    {summarizeMeta(entry.meta) || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 text-sm sm:justify-start">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          {msg('Previous')}
        </Button>
        <span>{msg('Page {page} of {pages}', { page, pages })}</span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
        >
          {msg('Next')}
        </Button>
      </div>
    </div>
  );
}
