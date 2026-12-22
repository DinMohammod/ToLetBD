import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { iconFor, priceUnitLabel, t } from '@/lib/catalog';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

/** On/off switch. A real button with aria-pressed, so it works with keyboards and screen readers. */
function Toggle({ on, onChange, label, disabled }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        on ? 'bg-primary' : 'bg-input',
      )}
    >
      <span
        className={cn(
          'inline-block size-5 rounded-full bg-white shadow transition-transform',
          on ? 'translate-x-5' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export default function AdminCatalogPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin-catalog'],
    queryFn: () => api('/admin/catalog'),
  });

  const update = useMutation({
    mutationFn: ({ kind, key, body }) =>
      api(`/admin/catalog/${kind}/${key}`, { method: 'PATCH', body }),
    onSuccess: () => {
      setError('');
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
    onError: (err) => setError(err.message),
  });

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Categories and forms')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Switch property types on or off and edit what each listing form asks. Every form change is saved as a new version; existing listings keep the version they used.',
          )}
        </p>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}
      {isLoading && <LoadingState />}

      {data?.categories.map((cat) => {
        const CatIcon = iconFor(cat.icon);
        return (
          <section
            key={cat.key}
            className="overflow-hidden rounded-xl border"
            aria-labelledby={`adm-${cat.key}`}
          >
            <div className="flex items-center justify-between gap-3 bg-muted/50 px-4 py-3">
              <h2 id={`adm-${cat.key}`} className="flex min-w-0 items-center gap-2 font-semibold">
                <CatIcon className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="truncate">{t(cat.name)}</span>
                {!cat.active && <Badge variant="danger">{msg('Off')}</Badge>}
              </h2>
              <Toggle
                on={cat.active}
                label={msg('{t} visible to the public', { t: t(cat.name) })}
                disabled={update.isPending}
                onChange={(active) =>
                  update.mutate({ kind: 'categories', key: cat.key, body: { active } })
                }
              />
            </div>
            <ul className="divide-y">
              {cat.subcategories.map((sub) => (
                <li key={sub.key} className="flex items-center gap-3 px-4 py-3">
                  <Toggle
                    on={sub.active}
                    label={msg('{t} visible to the public', { t: t(sub.name) })}
                    disabled={update.isPending}
                    onChange={(active) =>
                      update.mutate({ kind: 'subcategories', key: sub.key, body: { active } })
                    }
                  />
                  <Link
                    to={`/admin/catalog/${sub.key}`}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-md hover:text-primary"
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate font-medium',
                          !sub.active && 'text-muted-foreground',
                        )}
                      >
                        {t(sub.name)}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {msg('Version {currentVersion} · {fieldCount} fields ·', {
                          currentVersion: sub.currentVersion,
                          fieldCount: sub.fieldCount,
                        })}
                        {sub.priceUnits.map(priceUnitLabel).join(', ')}
                      </span>
                    </span>
                    <span className="hidden text-sm text-primary sm:inline">
                      {msg('Edit form')}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
