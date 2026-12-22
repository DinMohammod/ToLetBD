import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { LoadingState, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toastContext';
import { ApiError, api } from '@/lib/api';
import { formatBdt } from '@/lib/formatters';
import { msg } from '@/i18n';

const FIELDS = [
  ['priceBdt', msg('Price (৳)')],
  ['unlockLimit', msg('Unlocks')],
  ['validityDays', msg('Valid for (days)')],
];

function EditPack({ pack, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    name: pack.name,
    ...Object.fromEntries(FIELDS.map(([k]) => [k, String(pack[k])])),
    isActive: pack.isActive,
    note: '',
  }));
  const [errors, setErrors] = useState({});
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/category-packs/${pack.categorySlug}`, {
        method: 'PATCH',
        body: {
          name: form.name,
          ...Object.fromEntries(FIELDS.map(([k]) => [k, Number(form[k])])),
          isActive: form.isActive,
          note: form.note,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-category-packs'] });
      queryClient.invalidateQueries({ queryKey: ['pack-plans'] });
      toast(msg('{name} saved. New buyers get the new terms.', { name: form.name }));
      onClose();
    },
    onError: (err) =>
      setErrors(
        err instanceof ApiError && err.details?.length
          ? Object.fromEntries(err.details.map((d) => [d.path, d.message]))
          : { form: err.message },
      ),
  });
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="pack-name">{msg('Name')}</Label>
        <Input
          id="pack-name"
          maxLength={60}
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
        />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {FIELDS.map(([k, label]) => (
          <div key={k} className="grid gap-1.5">
            <Label htmlFor={`pack-${k}`}>{label}</Label>
            <Input
              id={`pack-${k}`}
              inputMode="numeric"
              value={form[k]}
              onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
              aria-invalid={Boolean(errors[k])}
            />
            {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
          </div>
        ))}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        {msg('{bdt} per unlock (single unlock is {bdt2}).', {
          bdt: formatBdt(Number(form.priceBdt) / Math.max(1, Number(form.unlockLimit))),
          bdt2: formatBdt(pack.singleUnlockBdt),
        })}
      </p>
      <CheckboxField
        id="pack-active"
        label={msg('On sale')}
        checked={form.isActive}
        onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
      />
      <div className="grid gap-1.5">
        <Label htmlFor="pack-note">{msg('Reason for the change (required)')}</Label>
        <Input
          id="pack-note"
          maxLength={200}
          value={form.note}
          onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
          aria-invalid={Boolean(errors.note)}
        />
        {errors.note && <p className="text-xs text-destructive">{errors.note}</p>}
      </div>
      {errors.form && <Alert variant="destructive">{errors.form}</Alert>}
      <p className="text-xs text-muted-foreground">
        {msg('Packs already bought keep their unlocks and end date.')}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>
          {msg('Cancel')}
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner />} {msg('Save pack')}
        </Button>
      </div>
    </form>
  );
}

/** All category packs in one table, with sales numbers and an edit dialog. Admin only. */
export function CategoryPacksAdmin() {
  const [editing, setEditing] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-category-packs'],
    queryFn: () => api('/admin/category-packs'),
    select: (d) => d.packs,
  });
  // The single unlock price, for the "per unlock" hint in the editor.
  const prices = useQuery({
    queryKey: ['pack-plans'],
    queryFn: () => api('/user/subscriptions/plans'),
  });
  const single = new Map(
    (prices.data?.groups ?? [])
      .flatMap((g) => g.packs)
      .map((p) => [p.categorySlug, p.singleUnlockBdt]),
  );

  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;
  return (
    <>
      <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">{msg('Pack')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Price')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Unlocks')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Days')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Sold / active')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{msg('Revenue')}</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.categorySlug} className="border-t">
                <td className="px-4 py-2.5">
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {msg('Only {categoryLabel}', { categoryLabel: p.categoryLabel })}
                    {!p.isActive && (
                      <Badge variant="outline" className="ml-2">
                        {msg('Off')}
                      </Badge>
                    )}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                  {formatBdt(p.priceBdt)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{p.unlockLimit}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{p.validityDays}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {p.sold} / {p.activeNow}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatBdt(p.revenueBdt)}</td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                    <Pencil aria-hidden /> {msg('Edit')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? msg('Edit {name}', { name: editing.name }) : ''}
        description={
          editing
            ? msg('Valid only for {categoryLabel} listings', {
                categoryLabel: editing.categoryLabel,
              })
            : ''
        }
      >
        {editing && (
          <EditPack
            key={editing.categorySlug}
            pack={{ ...editing, singleUnlockBdt: single.get(editing.categorySlug) ?? 0 }}
            onClose={() => setEditing(null)}
          />
        )}
      </Dialog>
    </>
  );
}
