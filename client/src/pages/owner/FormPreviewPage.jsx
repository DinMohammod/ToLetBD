import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { DynamicForm } from '@/components/forms/DynamicForm';
import { Alert } from '@/components/ui/alert';
import { iconFor, priceUnitLabel, t, useSubcategoryForm } from '@/lib/catalog';
import { NotFoundPage } from '@/pages/StatusPages';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

/** Lets an owner try a listing form. Nothing is saved: listing submission comes in M3. */
export default function FormPreviewPage() {
  const { key } = useParams();
  const { data, isLoading, error } = useSubcategoryForm(key);
  const [result, setResult] = useState(null);

  if (isLoading) return <LoadingState />;
  if (error?.status === 404) return <NotFoundPage />;
  if (error)
    return (
      <Alert variant="destructive">{msg('Could not load this form. Please try again.')}</Alert>
    );

  const { subcategory, fields, version } = data;
  const Icon = iconFor(subcategory.icon);
  const labelFor = Object.fromEntries(fields.map((f) => [f.key, f]));

  const show = (key, value) => {
    const f = labelFor[key];
    if (Array.isArray(value))
      return value.map((v) => t(f.options.find((o) => o.value === v)?.label)).join(', ');
    if (f.type === 'select') return t(f.options.find((o) => o.value === value)?.label);
    if (f.type === 'boolean') return value ? msg('Yes') : msg('No');
    return f.unit ? `${value} ${f.unit}` : String(value);
  };

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <Link
        to="/owner/forms"
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('All listing forms')}
      </Link>

      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">{t(subcategory.name)}</h1>
          <p className="text-sm text-muted-foreground">
            {msg('Form version {version} · rent', { version })}{' '}
            {subcategory.priceUnits.map(priceUnitLabel).join(' or ')}
          </p>
        </div>
      </div>

      <Alert>
        {msg(
          'This is a preview. Nothing is saved. Title, rent, area and photos are added when you create a listing from My listings. The exact address and your phone number are collected separately and stay locked until a renter pays.',
        )}
      </Alert>

      <div className="rounded-2xl border bg-card shadow-soft p-4 sm:p-6">
        <DynamicForm
          key={`${key}-${version}`}
          fields={fields}
          submitLabel={msg('Check my answers')}
          onSubmit={(values) => {
            setResult(values);
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          }}
        />
      </div>

      {result && (
        <div className="rounded-xl border border-success/40 bg-success/5 p-4 sm:p-6" role="status">
          <p className="font-medium text-success">
            {msg('All answers are valid. This is what renters would see:')}
          </p>
          {Object.keys(result).length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {msg('No optional details filled in.')}
            </p>
          ) : (
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {Object.entries(result).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-3 border-b py-1 sm:block sm:border-0"
                >
                  <dt className="text-muted-foreground">{t(labelFor[k].label)}</dt>
                  <dd className="text-right font-medium sm:text-left">{show(k, v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
