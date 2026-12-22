import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { t } from '@/lib/catalog';
import { cn } from '@/lib/utils';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

const CHILD_TYPE = { 0: 'division', 1: 'district', 2: 'upazila', 3: 'area' };

function useAdminChildren(parent) {
  return useQuery({
    queryKey: ['admin-locations', parent ?? ''],
    queryFn: () => api(`/admin/locations${parent ? `?parent=${encodeURIComponent(parent)}` : ''}`),
    select: (d) => d.items,
  });
}

/** One column of places. Upazila and area columns can add new places and switch them off. */
function Column({ title, parent, depth, selected, onSelect, canAdd }) {
  const queryClient = useQueryClient();
  const { data = [], isLoading } = useAdminChildren(parent);
  const [en, setEn] = useState('');
  const [bn, setBn] = useState('');
  const [error, setError] = useState('');
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-locations'] });
    queryClient.invalidateQueries({ queryKey: ['locations'] });
  };

  const add = useMutation({
    mutationFn: () =>
      api('/admin/locations', { method: 'POST', body: { parentKey: parent, name: { en, bn } } }),
    onSuccess: () => {
      setEn('');
      setBn('');
      setError('');
      refresh();
    },
    onError: (err) => setError(err.details?.[0]?.message || err.message),
  });
  const toggle = useMutation({
    mutationFn: (loc) =>
      api(`/admin/locations/${loc.key}`, { method: 'PATCH', body: { active: !loc.active } }),
    onSuccess: refresh,
    onError: (err) => setError(err.message),
  });

  return (
    <section className="flex min-w-0 flex-col rounded-xl border" aria-label={title}>
      <h2 className="border-b bg-muted/50 px-3 py-2 text-sm font-semibold">{title}</h2>
      {isLoading && <LoadingState className="justify-start p-3" />}
      {!isLoading && data.length === 0 && (
        <p className="p-3 text-sm text-muted-foreground">{msg('None yet.')}</p>
      )}
      <ul className="max-h-80 divide-y overflow-y-auto">
        {data.map((loc) => (
          <li key={loc.key} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelect?.(loc.key)}
              disabled={!onSelect}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-1 px-3 py-2 text-left text-sm',
                selected === loc.key && 'bg-accent font-medium',
                onSelect && 'hover:bg-accent',
                !loc.active && 'text-muted-foreground line-through',
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {t(loc.name)}{' '}
                {loc.name.bn && (
                  <span className="text-xs text-muted-foreground">{loc.name.bn}</span>
                )}
              </span>
              {onSelect && (
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
            </button>
            {canAdd && (
              <Button
                variant="ghost"
                size="sm"
                className="mr-1 h-7 px-2 text-xs"
                disabled={toggle.isPending}
                onClick={() => toggle.mutate(loc)}
              >
                {loc.active ? msg('Hide') : msg('Show')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canAdd && (
        <form
          className="mt-auto grid gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Input
            className="h-9"
            placeholder={msg('New {value} (English)', { value: CHILD_TYPE[depth] })}
            aria-label={msg('New {value} name in English', { value: CHILD_TYPE[depth] })}
            value={en}
            onChange={(e) => setEn(e.target.value)}
          />
          <Input
            className="h-9"
            placeholder="বাংলা নাম"
            aria-label={msg('New {value} name in Bangla', { value: CHILD_TYPE[depth] })}
            value={bn}
            onChange={(e) => setBn(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={!en.trim() || add.isPending}>
            <Plus /> {msg('Add')}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
      )}
    </section>
  );
}

export default function AdminLocationsPage() {
  const [division, setDivision] = useState('chattogram');
  const [district, setDistrict] = useState('chattogram.cumilla');
  const [upazila, setUpazila] = useState(null);

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Areas')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Divisions and districts are fixed. Add upazilas and areas as the service reaches new places. Hidden places cannot be picked for new listings.',
          )}
        </p>
      </div>
      <Alert>
        {msg(
          'The built-in Cumilla area list is a starting point. Check the names and add the areas that are missing.',
        )}
      </Alert>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Column
          title={msg('Division')}
          depth={0}
          selected={division}
          onSelect={(k) => {
            setDivision(k);
            setDistrict(null);
            setUpazila(null);
          }}
        />
        <Column
          key={division}
          title={msg('District')}
          parent={division}
          depth={1}
          selected={district}
          onSelect={(k) => {
            setDistrict(k);
            setUpazila(null);
          }}
        />
        {district ? (
          <Column
            key={district}
            title={msg('Upazila / Thana')}
            parent={district}
            depth={2}
            selected={upazila}
            onSelect={setUpazila}
            canAdd
          />
        ) : (
          <EmptyColumn text={msg('Pick a district')} />
        )}
        {upazila ? (
          <Column key={upazila} title={msg('Area')} parent={upazila} depth={3} canAdd />
        ) : (
          <EmptyColumn text={msg('Pick an upazila to see its areas')} />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        <Badge variant="secondary">{msg('Tip')}</Badge>{' '}
        {msg(
          "Names cannot hold contact or address details. The English name sets the place's key and cannot be changed later.",
        )}
      </p>
    </div>
  );
}

function EmptyColumn({ text }) {
  return (
    <div className="flex items-center justify-center rounded-2xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
