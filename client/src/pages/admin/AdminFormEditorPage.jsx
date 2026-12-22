import { useId, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, History, Lock, Plus, Trash2 } from 'lucide-react';
import {
  FIELD_SECTION_KEYS,
  FIELD_TYPES,
  PRICE_UNIT_KEYS,
  fieldDefinitionSchema,
  formFieldsSchema,
} from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { ApiError, api } from '@/lib/api';
import { priceUnitLabel, sectionLabel, t } from '@/lib/catalog';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { formatDateTime } from '@/lib/formatters';
import { msg } from '@/i18n';

const TYPE_LABELS = {
  text: msg('Short text'),
  textarea: msg('Long text'),
  number: msg('Number'),
  select: msg('One choice'),
  multiselect: msg('Several choices'),
  boolean: msg('Yes / no'),
  date: msg('Date'),
};
const hasOptions = (type) => type === 'select' || type === 'multiselect';
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
const toNumber = (v) =>
  v === '' || v === undefined || Number.isNaN(Number(v)) ? undefined : Number(v);

/** Removes empty optional settings so the saved definition stays clean. */
function cleanField(f) {
  const out = { ...f };
  for (const k of ['help', 'unit']) if (!out[k]) delete out[k];
  for (const k of ['min', 'max', 'maxLength']) if (out[k] === undefined) delete out[k];
  if (!hasOptions(out.type)) delete out.options;
  if (out.type !== 'number') {
    delete out.min;
    delete out.max;
    delete out.integer;
    delete out.unit;
  }
  if (out.type !== 'text' && out.type !== 'textarea') delete out.maxLength;
  if (out.type === 'boolean') out.required = false;
  return out;
}

function SmallInput({ label, ...props }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input id={id} className="h-9" {...props} />
    </div>
  );
}

function OptionsEditor({ options = [], onChange, existingValues }) {
  const set = (i, patch) => onChange(options.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  return (
    <div className="grid gap-2">
      <span className="text-xs text-muted-foreground">{msg('Options')}</span>
      {options.map((o, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
          <Input
            className="h-9"
            aria-label={msg('Option label in English')}
            value={o.label.en}
            onChange={(e) => {
              const en = e.target.value;
              // Values of options already in use never change; new options get a value from the label.
              set(i, {
                label: { ...o.label, en },
                ...(existingValues.has(o.value) ? {} : { value: slug(en) }),
              });
            }}
          />
          <Input
            className="h-9"
            aria-label={msg('Option label in Bangla')}
            placeholder="বাংলা"
            value={o.label.bn}
            onChange={(e) => set(i, { label: { ...o.label, bn: e.target.value } })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={msg('Remove option {en}', { en: o.label.en })}
            onClick={() => onChange(options.filter((_, j) => j !== i))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => onChange([...options, { value: '', label: { en: '', bn: '' } }])}
      >
        <Plus /> {msg('Add option')}
      </Button>
    </div>
  );
}

function FieldCard({ field, index, count, onChange, onRemove, onMove, problem, existingValues }) {
  const set = (patch) => onChange({ ...field, ...patch });
  return (
    <li className="rounded-2xl border bg-card shadow-soft p-4" id={`edit-${field.key}`}>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{field.key}</code>
        <Badge variant="secondary">{TYPE_LABELS[field.type]}</Badge>
        {field.locked && (
          <Badge variant="locked" title={msg('Built-in field: can be relabeled, not removed')}>
            <Lock aria-hidden /> {msg('Built-in')}
          </Badge>
        )}
        <div className="ml-auto flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={msg('Move up')}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={msg('Move down')}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown className="size-4" />
          </Button>
          {!field.locked && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={msg('Remove {en}', { en: field.label.en })}
              onClick={onRemove}
            >
              <Trash2 className="size-4 text-destructive" />
            </Button>
          )}
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <SmallInput
          label={msg('Label (English)')}
          value={field.label.en}
          onChange={(e) => set({ label: { ...field.label, en: e.target.value } })}
        />
        <SmallInput
          label={msg('Label (Bangla)')}
          value={field.label.bn}
          onChange={(e) => set({ label: { ...field.label, bn: e.target.value } })}
        />
        <div className="grid gap-1.5">
          <Label htmlFor={`section-${field.key}`} className="text-xs text-muted-foreground">
            {msg('Section')}
          </Label>
          <NativeSelect
            id={`section-${field.key}`}
            className="h-9"
            value={field.section}
            onChange={(e) => set({ section: e.target.value })}
          >
            {FIELD_SECTION_KEYS.map((s) => (
              <option key={s} value={s}>
                {sectionLabel(s)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <SmallInput
          label={msg('Help text (optional)')}
          value={field.help || ''}
          onChange={(e) => set({ help: e.target.value })}
        />
        {field.type === 'number' && (
          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
            <SmallInput
              label={msg('Minimum')}
              inputMode="decimal"
              value={field.min ?? ''}
              onChange={(e) => set({ min: toNumber(e.target.value) })}
            />
            <SmallInput
              label={msg('Maximum')}
              inputMode="decimal"
              value={field.max ?? ''}
              onChange={(e) => set({ max: toNumber(e.target.value) })}
            />
            <SmallInput
              label={msg('Unit')}
              value={field.unit || ''}
              onChange={(e) => set({ unit: e.target.value })}
            />
          </div>
        )}
        {hasOptions(field.type) && (
          <div className="sm:col-span-2">
            <OptionsEditor
              options={field.options}
              existingValues={existingValues}
              onChange={(options) => set({ options })}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          {field.type !== 'boolean' && (
            <CheckboxField
              id={`req-${field.key}`}
              label={field.locked ? msg('Required (built-in)') : msg('Required')}
              checked={field.required}
              disabled={field.locked}
              onChange={(e) => set({ required: e.target.checked })}
            />
          )}
          {field.type === 'number' && (
            <CheckboxField
              id={`int-${field.key}`}
              label={msg('Whole numbers only')}
              checked={Boolean(field.integer)}
              onChange={(e) => set({ integer: e.target.checked })}
            />
          )}
        </div>
      </div>
      {problem && <p className="mt-3 text-sm text-destructive">{problem}</p>}
    </li>
  );
}

function AddFieldForm({ existingKeys, onAdd }) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState('text');
  const [error, setError] = useState('');
  const key = slug(label);

  const add = () => {
    const draft = {
      key,
      label: { en: label.trim(), bn: '' },
      type,
      section: type === 'multiselect' ? 'facilities' : 'details',
      required: false,
      ...(hasOptions(type)
        ? {
            options: [
              { value: 'option_1', label: { en: msg('Option 1'), bn: '' } },
              { value: 'option_2', label: { en: msg('Option 2'), bn: '' } },
            ],
          }
        : {}),
    };
    if (existingKeys.has(key)) return setError(msg('A field with this name already exists'));
    const r = fieldDefinitionSchema.safeParse(draft);
    if (!r.success) return setError(r.error.issues[0].message);
    setError('');
    setLabel('');
    onAdd(r.data);
  };

  return (
    <div className="rounded-xl border border-dashed p-4">
      <h3 className="font-medium">{msg('Add a field')}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <SmallInput
          label={msg('Label (English)')}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={msg('For example: Generator backup hours')}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="new-field-type" className="text-xs text-muted-foreground">
            {msg('Type')}
          </Label>
          <NativeSelect
            id="new-field-type"
            className="h-9"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {FIELD_TYPES.map((ft) => (
              <option key={ft} value={ft}>
                {TYPE_LABELS[ft]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="button" onClick={add} disabled={!label.trim()} className="w-full sm:w-auto">
          <Plus /> {msg('Add')}
        </Button>
      </div>
      {key && <p className="mt-2 text-xs text-muted-foreground">{msg('Key: {key}', { key })}</p>}
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}

function PriceUnitsCard({ subKey, initial }) {
  const queryClient = useQueryClient();
  const [units, setUnits] = useState(initial);
  const [msg, setMsg] = useState(null);
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/catalog/subcategories/${subKey}`, {
        method: 'PATCH',
        body: { priceUnits: units },
      }),
    onSuccess: () => {
      setMsg({ ok: true, text: msg('Saved.') });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
    onError: (err) => setMsg({ ok: false, text: err.details?.[0]?.message || err.message }),
  });
  return (
    <section className="rounded-xl border p-4" aria-labelledby="units-title">
      <h2 id="units-title" className="font-semibold">
        {msg('How rent is charged')}
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
        {PRICE_UNIT_KEYS.map((u) => (
          <CheckboxField
            key={u}
            id={`unit-${u}`}
            label={priceUnitLabel(u)}
            checked={units.includes(u)}
            onChange={(e) =>
              setUnits(e.target.checked ? [...units, u] : units.filter((x) => x !== u))
            }
          />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
          {msg('Save')}
        </Button>
        {msg && (
          <span className={msg.ok ? 'text-sm text-success' : 'text-sm text-destructive'}>
            {msg.text}
          </span>
        )}
      </div>
    </section>
  );
}

function Editor({ data, subKey, onSaved }) {
  const queryClient = useQueryClient();
  const [fields, setFields] = useState(data.fields);
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState([]);
  const optionValuesInUse = new Set(
    data.fields.flatMap((f) => (f.options || []).map((o) => o.value)),
  );
  const dirty = JSON.stringify(fields) !== JSON.stringify(data.fields);

  const versions = useQuery({
    queryKey: ['form-versions', subKey],
    queryFn: () => api(`/admin/catalog/subcategories/${subKey}/versions`),
  });

  const save = useMutation({
    mutationFn: (cleaned) =>
      api(`/admin/catalog/subcategories/${subKey}/form`, {
        method: 'PUT',
        body: { fields: cleaned, expectedVersion: data.version, note },
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['admin-form', subKey], res);
      queryClient.invalidateQueries({ queryKey: ['form-versions', subKey] });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['catalog-form', subKey] });
      onSaved(res.version);
    },
    onError: (err) => {
      const details =
        err instanceof ApiError && err.details?.length
          ? err.details
          : [{ path: '', message: err.message }];
      setProblems(details);
    },
  });

  const submit = (e) => {
    e.preventDefault();
    const cleaned = fields.map(cleanField);
    const r = formFieldsSchema.safeParse(cleaned);
    if (!r.success) {
      setProblems(
        r.error.issues.map((i) => ({ path: ['fields', ...i.path].join('.'), message: i.message })),
      );
      return;
    }
    if (note.trim().length < 3) {
      setProblems([{ path: 'note', message: msg('Say briefly what changed') }]);
      return;
    }
    save.mutate(r.data);
  };

  const problemFor = (i) =>
    problems.find((p) => p.path === `fields.${i}` || p.path.startsWith(`fields.${i}.`))?.message;
  const generalProblems = problems.filter((p) => !/^fields\.\d+/.test(p.path));

  const move = (i, dir) => {
    const next = [...fields];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setFields(next);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem] lg:items-start">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <ol className="grid gap-3">
          {fields.map((f, i) => (
            <FieldCard
              key={f.key}
              field={f}
              index={i}
              count={fields.length}
              existingValues={optionValuesInUse}
              problem={problemFor(i)}
              onChange={(nf) => setFields(fields.map((x, j) => (j === i ? nf : x)))}
              onRemove={() => setFields(fields.filter((_, j) => j !== i))}
              onMove={(dir) => move(i, dir)}
            />
          ))}
        </ol>
        <AddFieldForm
          existingKeys={new Set(fields.map((f) => f.key))}
          onAdd={(f) => setFields([...fields, f])}
        />

        {/* Save bar stays in view at the bottom of the screen while editing. */}
        <div className="sticky bottom-0 -mx-4 grid gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          {generalProblems.map((p, i) => (
            <Alert key={i} variant="destructive">
              {p.message}
            </Alert>
          ))}
          {problems.length > 0 && generalProblems.length === 0 && (
            <Alert variant="destructive">
              {msg('Some fields need attention. Check the messages above.')}
            </Alert>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label={msg('What changed')}
              placeholder={msg('What changed? For example: added generator hours')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
            />
            <Button type="submit" disabled={!dirty || save.isPending} className="w-full sm:w-auto">
              {save.isPending
                ? msg('Saving...')
                : msg('Save as version {value}', { value: data.version + 1 })}
            </Button>
          </div>
        </div>
      </form>

      <aside className="grid gap-4">
        <PriceUnitsCard subKey={subKey} initial={data.subcategory.priceUnits} />
        <section className="rounded-xl border p-4" aria-labelledby="history-title">
          <h2 id="history-title" className="flex items-center gap-2 font-semibold">
            <History className="size-4" aria-hidden /> {msg('Versions')}
          </h2>
          <ol className="mt-3 grid gap-2 text-sm">
            {versions.data?.items.map((v) => (
              <li key={v.version} className="flex gap-2">
                <Badge variant={v.version === data.version ? 'default' : 'secondary'}>
                  v{v.version}
                </Badge>
                <span className="min-w-0">
                  <span className="block truncate">{v.note}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(v.createdAt)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  );
}

export default function AdminFormEditorPage() {
  const { key } = useParams();
  const [savedVersion, setSavedVersion] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-form', key],
    queryFn: () => api(`/admin/catalog/subcategories/${encodeURIComponent(key)}`),
  });

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <Link
        to="/admin/catalog"
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('All categories')}
      </Link>
      {isLoading && <LoadingState />}
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {data && (
        <>
          <div>
            <h1 className="text-xl font-semibold sm:text-2xl">
              {msg('{t} form', { t: t(data.subcategory.name) })}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {msg(
                'Current version {version}. Built-in fields can be relabeled but not removed. Fields for address, phone, map location or ID are never allowed: the platform keeps those locked.',
                { version: data.version },
              )}
            </p>
          </div>
          {savedVersion === data.version && (
            <Alert variant="success" role="status">
              {msg(
                'Saved as version {version}. New listings use it; existing listings keep theirs.',
                { version: data.version },
              )}
            </Alert>
          )}
          {/* key resets the editor after a save moves to a new version */}
          <Editor key={data.version} data={data} subKey={key} onSaved={setSavedVersion} />
        </>
      )}
    </div>
  );
}
