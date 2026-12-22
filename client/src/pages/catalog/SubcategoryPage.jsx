import { Link, useParams } from 'react-router';
import { ArrowLeft, Lock } from 'lucide-react';
import { FIELD_SECTION_KEYS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRole } from '@/auth/context';
import { iconFor, priceUnitLabel, sectionLabel, t, useSubcategoryForm } from '@/lib/catalog';
import { usePublicPricing } from '@/lib/pricing';
import { NotFoundPage } from '@/pages/StatusPages';
import { ListingCard, ListingGrid } from '@/components/listings/ListingCard';
import { usePublicListings } from '@/lib/listings';
import { LoadingState } from '@/components/ui/feedback';
import { formatPrice } from '@/lib/formatters';
import { useDocumentMeta } from '@/lib/meta';
import { tr, msg } from '@/i18n';

function SubcategoryListings({ subKey }) {
  const { data, isLoading } = usePublicListings({ subcategory: subKey, limit: 24 });
  return (
    <section className="grid gap-3" aria-labelledby="listings-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="listings-title" className="text-lg font-semibold">
          {msg('Listings')}
          {data ? ` (${data.total})` : ''}
        </h2>
        <Button asChild variant="outline" size="sm">
          <Link to={`/listings?subcategory=${subKey}`}>{msg('Search & filter')}</Link>
        </Button>
      </div>
      {isLoading && <LoadingState className="justify-start py-2" />}
      {data?.items.length === 0 && (
        <p className="rounded-2xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
          {msg('No listings of this type yet.')}
        </p>
      )}
      {data?.items.length > 0 && (
        <ListingGrid>
          {data.items.map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </ListingGrid>
      )}
    </section>
  );
}

/** Public page for one property type: what its listings show for free and what stays locked. */
export default function SubcategoryPage() {
  const { key } = useParams();
  const { isOwner } = useRole();
  const { data, isLoading, error } = useSubcategoryForm(key);
  const { data: prices } = usePublicPricing();
  const unlockPrice = prices?.get(key);
  useDocumentMeta(
    data?.subcategory
      ? {
          title: t(data.subcategory.name),
          description: `${t(data.subcategory.name)}: ${tr('meta.categoriesDescription')}`,
          url: `/categories/${key}`,
        }
      : null,
  );

  if (isLoading) return <LoadingState />;
  if (error?.status === 404) return <NotFoundPage />;
  if (error)
    return (
      <Alert variant="destructive">{msg('Could not load this page. Please try again.')}</Alert>
    );

  const { subcategory, fields } = data;
  const Icon = iconFor(subcategory.icon);
  const sections = FIELD_SECTION_KEYS.map((s) => ({
    key: s,
    fields: fields.filter((f) => (f.section || 'details') === s),
  })).filter((s) => s.fields.length);

  return (
    <div className="grid gap-6 sm:gap-8">
      <Link
        to={`/categories#${subcategory.categoryKey}`}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('All categories')}
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold sm:text-2xl">{t(subcategory.name)}</h1>
            {subcategory.name.bn && <p className="text-muted-foreground">{subcategory.name.bn}</p>}
            <p className="mt-1 text-sm text-muted-foreground">
              {msg('Rent is charged')} {subcategory.priceUnits.map(priceUnitLabel).join(' or ')}.
            </p>
          </div>
        </div>
        {isOwner && (
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to={`/owner/forms/${subcategory.key}`}>{msg('Preview the listing form')}</Link>
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <section className="rounded-xl border p-4 sm:p-6 lg:col-span-2" aria-labelledby="free-info">
          <h2 id="free-info" className="flex flex-wrap items-center gap-2 font-semibold">
            {msg('Free to see on every listing')} <Badge variant="free">{msg('Free')}</Badge>
          </h2>
          <div className="mt-4 grid gap-5">
            {sections.map((s) => (
              <div key={s.key}>
                <h3 className="text-sm font-medium text-muted-foreground">{sectionLabel(s.key)}</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {/* Facility lists show the facilities themselves, not just the word "Facilities". */}
                  {s.fields
                    .flatMap((f) =>
                      f.type === 'multiselect' && f.section === 'facilities'
                        ? f.options.map((o) => ({ id: `${f.key}.${o.value}`, text: t(o.label) }))
                        : [{ id: f.key, text: t(f.label) }],
                    )
                    .map((item) => (
                      <li
                        key={item.id}
                        className="rounded-md border bg-muted/40 px-2.5 py-1 text-sm"
                      >
                        {item.text}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section
          className="rounded-xl border border-warning/40 bg-warning/5 p-4 sm:p-6"
          aria-labelledby="locked-info"
        >
          <h2 id="locked-info" className="flex flex-wrap items-center gap-2 font-semibold">
            {msg('Unlocked after payment')}
            <Badge variant="locked">
              <Lock aria-hidden /> {msg('Locked')}
            </Badge>
          </h2>
          <ul className="mt-4 grid gap-2 text-sm">
            <li>{msg("Owner's phone number")}</li>
            <li>{msg('Exact address')}</li>
            <li>{msg('Google Maps location')}</li>
          </ul>
          {unlockPrice && (
            <p className="mt-4 text-lg font-bold text-primary">
              {formatPrice(unlockPrice.amountBdt)}
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                {msg('one-time unlock fee')}
              </span>
            </p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            {msg('One payment unlocks these for that property for good. Visit requests are free.')}
          </p>
        </section>
      </div>

      <SubcategoryListings subKey={subcategory.key} />
    </div>
  );
}
