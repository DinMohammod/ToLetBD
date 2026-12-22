import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { t } from '@/lib/catalog';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { formatDate, formatPrice } from '@/lib/formatters';
import { msg } from '@/i18n';

function PriceHistory({ subKey }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-pricing-history', subKey],
    queryFn: () => api(`/admin/pricing/${subKey}/history`),
  });
  if (isLoading)
    return <p className="text-xs text-muted-foreground">{msg('Loading history...')}</p>;
  if (error) return <p className="text-xs text-destructive">{error.message}</p>;
  return (
    <ul className="mt-2 grid gap-1.5 border-t pt-2 text-xs text-muted-foreground">
      {data.history.map((h) => (
        <li key={h.version} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <span className="font-medium text-foreground">v{h.version}</span> ·{' '}
            {formatPrice(h.amountBdt)} — {h.note}
          </span>
          <span>
            {h.changedBy} · {formatDate(h.changedAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PriceRow({ item, onFeedback }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [amount, setAmount] = useState(String(item.amountBdt));
  const [note, setNote] = useState('');
  const [rowError, setRowError] = useState('');

  const save = useMutation({
    mutationFn: () =>
      api(`/admin/pricing/${item.subcategoryKey}`, {
        method: 'PATCH',
        body: {
          amountBdt: Number(amount),
          expectedVersion: item.version,
          note,
        },
      }),
    onSuccess: () => {
      setEditing(false);
      setNote('');
      setRowError('');
      queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
      queryClient.invalidateQueries({ queryKey: ['admin-pricing-history', item.subcategoryKey] });
      queryClient.invalidateQueries({ queryKey: ['pricing'] });
      onFeedback({
        ok: true,
        text: msg('Updated unlock fee for {t}.', { t: t(item.subcategoryName) }),
      });
    },
    onError: (err) => setRowError(err.details?.[0]?.message || err.message),
  });

  return (
    <div className="grid gap-2 border-t p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t(item.subcategoryName)}</span>
            <Badge variant="secondary">v{item.version}</Badge>
            {!item.active && <Badge variant="outline">{msg('Hidden')}</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">{item.lastNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold text-primary">{formatPrice(item.amountBdt)}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? msg('Hide history') : msg('History')}
          </Button>
          {!editing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setAmount(String(item.amountBdt));
                setNote('');
                setRowError('');
                setEditing(true);
              }}
            >
              {msg('Edit')}
            </Button>
          )}
        </div>
      </div>

      {editing && (
        <form
          className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[8rem_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            setRowError('');
            save.mutate();
          }}
        >
          <Input
            type="number"
            inputMode="numeric"
            min="0"
            max="10000"
            aria-label={msg('Unlock fee in BDT')}
            placeholder="BDT"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <Input
            aria-label={msg('Reason for change')}
            placeholder={msg('Reason for this price change')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={save.isPending || note.trim().length < 3}>
              {save.isPending ? msg('Saving...') : msg('Save')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditing(false);
                setRowError('');
              }}
            >
              {msg('Cancel')}
            </Button>
          </div>
          {rowError && <p className="text-sm text-destructive sm:col-span-3">{rowError}</p>}
        </form>
      )}

      {showHistory && <PriceHistory subKey={item.subcategoryKey} />}
    </div>
  );
}

export default function AdminPricingPage() {
  const [feedback, setFeedback] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-pricing'],
    queryFn: () => api('/admin/pricing'),
    select: (d) => d.items,
  });

  const groups = (data ?? []).reduce((acc, item) => {
    let group = acc.find((g) => g.key === item.categoryKey);
    if (!group) {
      group = { key: item.categoryKey, name: item.categoryName, items: [] };
      acc.push(group);
    }
    group.items.push(item);
    return acc;
  }, []);

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Unlock pricing')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Set the one-time BDT fee renters pay to unlock owner contact details and exact location. Every change is versioned and recorded in the audit log.',
          )}
        </p>
      </div>
      {feedback && <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>}
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}

      {groups.map((group) => (
        <section key={group.key} className="overflow-hidden rounded-2xl border bg-card shadow-soft">
          <h2 className="bg-muted/50 px-4 py-3 text-sm font-semibold">{t(group.name)}</h2>
          {group.items.map((item) => (
            <PriceRow key={item.subcategoryKey} item={item} onFeedback={setFeedback} />
          ))}
        </section>
      ))}
    </div>
  );
}
