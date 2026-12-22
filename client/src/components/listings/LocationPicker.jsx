import { Label } from '@/components/ui/label';
import { getLang, tr, msg } from '@/i18n';
import { NativeSelect } from '@/components/ui/select';
import { t } from '@/lib/catalog';
import { useLocations } from '@/lib/listings';

const LEVELS = ['location.division', 'location.district', 'location.upazila', 'location.area'];

/** The keys of a place and its ancestors: a.b.c -> [a, a.b, a.b.c] */
const pathOf = (key) =>
  key ? key.split('.').map((_, i, parts) => parts.slice(0, i + 1).join('.')) : [];

function Level({ index, parent, value, onPick, idPrefix }) {
  const { data: options = [], isLoading } = useLocations(parent, {
    enabled: index === 0 || Boolean(parent),
  });
  // A level with nothing under it (e.g. upazilas of a district not added yet) is skipped.
  if (index > 0 && !isLoading && options.length === 0) return null;
  const id = `${idPrefix}-${index}`;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {tr(LEVELS[index])}
        {index === 3 && (
          <span className="font-normal text-muted-foreground"> {msg('(optional)')}</span>
        )}
      </Label>
      <NativeSelect
        id={id}
        value={value ?? ''}
        disabled={isLoading}
        onChange={(e) => onPick(e.target.value || parent || '')}
      >
        <option value="">{isLoading ? tr('common.loading') : tr('location.choose')}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {t(o.name)}
            {getLang() === 'en' && o.name.bn && o.name.bn !== o.name.en ? ` (${o.name.bn})` : ''}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/**
 * Division > district > upazila > area, one select per level. value/onChange hold the most specific
 * key picked. Picking a higher level clears the levels below it.
 */
export function LocationPicker({ value, onChange, error, idPrefix = 'loc' }) {
  const path = pathOf(value);
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) =>
          i === 0 || path[i - 1] ? (
            <Level
              key={i}
              index={i}
              parent={i === 0 ? undefined : path[i - 1]}
              value={path[i]}
              onPick={onChange}
              idPrefix={idPrefix}
            />
          ) : null,
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
