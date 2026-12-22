import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FIELD_SECTION_KEYS, buildDetailsSchema, compactDetails } from '@pp/shared';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { sectionLabel, t } from '@/lib/catalog';
import { cn } from '@/lib/utils';
import { msg, translateText } from '@/i18n';

const WIDE_TYPES = new Set(['textarea', 'multiselect']);

/** Empty starting values: inputs need '' (not undefined) and checkbox groups need []. */
function emptyValues(fields) {
  return Object.fromEntries(
    fields.map((f) => [f.key, f.type === 'multiselect' ? [] : f.type === 'boolean' ? false : '']),
  );
}

function FieldInput({ field, register, error }) {
  const id = `field-${field.key}`;
  const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined;
  const common = { id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy };

  switch (field.type) {
    case 'textarea':
      return <Textarea {...common} maxLength={field.maxLength} {...register(field.key)} />;
    case 'select':
      return (
        <NativeSelect {...common} {...register(field.key)}>
          <option value="">{msg('Choose...')}</option>
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.label)}
            </option>
          ))}
        </NativeSelect>
      );
    case 'multiselect':
      return (
        <div
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
          role="group"
          aria-labelledby={`${id}-label`}
        >
          {field.options.map((o) => (
            <CheckboxField
              key={o.value}
              id={`${id}-${o.value}`}
              label={t(o.label)}
              value={o.value}
              {...register(field.key)}
            />
          ))}
        </div>
      );
    case 'boolean':
      return <CheckboxField id={id} label={msg('Yes')} {...register(field.key)} />;
    case 'number':
      return (
        <div className="relative">
          <Input
            {...common}
            inputMode={field.integer ? 'numeric' : 'decimal'}
            className={field.unit ? 'pr-20' : undefined}
            {...register(field.key)}
          />
          {field.unit && (
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
              {msg(field.unit)}
            </span>
          )}
        </div>
      );
    case 'date':
      return <Input {...common} type="date" {...register(field.key)} />;
    default:
      return <Input {...common} maxLength={field.maxLength} {...register(field.key)} />;
  }
}

/**
 * Renders a subcategory's listing form from its field definitions and validates it with the same
 * rules the server uses. onSubmit receives only the filled-in values, already converted (numbers as
 * numbers). Used by the owner form preview now and by the listing form in M3.
 */
export function DynamicForm({ fields, onSubmit, submitLabel = 'Save', defaultValues, footer }) {
  const schema = useMemo(() => buildDetailsSchema(fields), [fields]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { ...emptyValues(fields), ...defaultValues },
  });

  const sections = FIELD_SECTION_KEYS.map((key) => ({
    key,
    fields: fields.filter((f) => (f.section || 'details') === key),
  })).filter((s) => s.fields.length);

  return (
    <form
      onSubmit={handleSubmit((values) => onSubmit(compactDetails(values)))}
      className="grid gap-6 sm:gap-8"
      noValidate
    >
      {sections.map((section) => (
        <fieldset key={section.key} className="grid gap-4">
          <legend className="mb-1 text-base font-semibold">{sectionLabel(section.key)}</legend>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-x-6">
            {section.fields.map((field) => {
              const error = errors[field.key]?.message;
              const id = `field-${field.key}`;
              return (
                <div
                  key={field.key}
                  className={cn(
                    'grid content-start gap-2',
                    WIDE_TYPES.has(field.type) && 'sm:col-span-2',
                  )}
                >
                  {field.type === 'multiselect' ? (
                    <span
                      id={`${id}-label`}
                      // When the field is named like its section (Facilities), the section heading already says it.
                      className={cn(
                        'text-sm font-medium',
                        t(field.label) === sectionLabel(field.section || 'details') && 'sr-only',
                      )}
                    >
                      {t(field.label)}
                      {field.required && <RequiredMark />}
                    </span>
                  ) : (
                    <Label htmlFor={id}>
                      {t(field.label)}
                      {field.required && <RequiredMark />}
                    </Label>
                  )}
                  <FieldInput field={field} register={register} error={error} />
                  {error ? (
                    <p id={`${id}-error`} className="text-sm text-destructive">
                      {error}
                    </p>
                  ) : field.help ? (
                    <p id={`${id}-help`} className="text-xs text-muted-foreground">
                      {translateText(field.help)}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}

function RequiredMark() {
  return (
    <span className="text-destructive" aria-label={msg('required')}>
      {' '}
      *
    </span>
  );
}
