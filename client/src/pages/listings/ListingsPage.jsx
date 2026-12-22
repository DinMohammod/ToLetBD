import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { AVAILABILITY_VALUES } from '@pp/shared';
import { ListingCard, ListingCardSkeleton, ListingGrid } from '@/components/listings/ListingCard';
import { EmptyState, PageHeader } from '@/components/ui/feedback';
import { LocationPicker } from '@/components/listings/LocationPicker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { t, useCatalog } from '@/lib/catalog';
import { useI18n } from '@/i18n';
import { availabilityLabel, usePublicListings } from '@/lib/listings';

const FILTER_KEYS = [
  'q',
  'category',
  'subcategory',
  'location',
  'minRent',
  'maxRent',
  'availability',
  'bedrooms',
  'furnishing',
  'tenantType',
  'gender',
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'browse.sortNewest' },
  { value: 'rent_asc', label: 'browse.sortRentAsc' },
  { value: 'rent_desc', label: 'browse.sortRentDesc' },
];

const FURNISHING_OPTIONS = [
  { value: 'unfurnished', label: 'browse.unfurnished' },
  { value: 'semi_furnished', label: 'browse.semiFurnished' },
  { value: 'furnished', label: 'browse.furnished' },
];

const TENANT_OPTIONS = [
  { value: 'family', label: 'browse.family' },
  { value: 'small_family', label: 'browse.smallFamily' },
  { value: 'bachelor_male', label: 'browse.bachelorMale' },
  { value: 'bachelor_female', label: 'browse.bachelorFemale' },
  { value: 'any', label: 'common.any' },
];

export default function ListingsPage() {
  const [params, setParams] = useSearchParams();
  const { data: categories = [] } = useCatalog();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { t: tx } = useI18n();

  const qParam = params.get('q') || '';
  const category = params.get('category') || '';
  const subcategory = params.get('subcategory') || '';
  const location = params.get('location') || '';
  const minRent = params.get('minRent') || '';
  const maxRent = params.get('maxRent') || '';
  const availability = params.get('availability') || '';
  const bedrooms = params.get('bedrooms') || '';
  const furnishing = params.get('furnishing') || '';
  const tenantType = params.get('tenantType') || '';
  const gender = params.get('gender') || '';
  const sort = params.get('sort') || 'newest';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(qParam);
  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  const queryParams = {
    q: qParam,
    category,
    subcategory,
    location,
    minRent,
    maxRent,
    availability,
    bedrooms,
    furnishing,
    tenantType,
    gender,
    sort: sort === 'newest' ? '' : sort,
    page: page > 1 ? String(page) : '',
    limit: '20',
  };

  const { data, isLoading, error } = usePublicListings(queryParams);
  const total = data?.total ?? 0;
  const pages = data ? Math.max(1, Math.ceil(total / data.limit)) : 1;

  const activeCount = FILTER_KEYS.filter((k) => Boolean(params.get(k))).length;

  const updateParams = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, String(v));
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };

  const clearAll = () => {
    setSearchInput('');
    setParams({});
  };

  const onSearchSubmit = (e) => {
    e.preventDefault();
    updateParams({ q: searchInput.trim() });
  };

  const availableSubcategories = category
    ? categories.find((c) => c.key === category)?.subcategories || []
    : categories.flatMap((c) => c.subcategories);

  return (
    <div className="grid gap-5 sm:gap-6">
      <PageHeader title={tx('browse.title')} description={tx('browse.description')} />

      <div className="grid gap-3 rounded-2xl border bg-card p-3 shadow-soft sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={onSearchSubmit} className="flex flex-1 gap-2">
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tx('browse.searchPlaceholder')}
              aria-label={tx('browse.searchLabel')}
            />
            <Button type="submit">
              <Search className="size-4" aria-hidden /> {tx('common.search')}
            </Button>
          </form>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((o) => !o)}
            >
              <SlidersHorizontal className="size-4" aria-hidden /> {tx('browse.filters')}
              {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
            </Button>
            <NativeSelect
              aria-label={tx('browse.sortLabel')}
              className="w-44"
              value={sort}
              onChange={(e) =>
                updateParams({ sort: e.target.value === 'newest' ? '' : e.target.value })
              }
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {tx(o.label)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {filtersOpen && (
          <section
            aria-label={tx('browse.filtersLabel')}
            className="grid animate-in gap-4 rounded-xl border-t bg-card pt-4 duration-150 fade-in"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="f-category">{tx('browse.category')}</Label>
                <NativeSelect
                  id="f-category"
                  value={category}
                  onChange={(e) => updateParams({ category: e.target.value, subcategory: '' })}
                >
                  <option value="">{tx('browse.allCategories')}</option>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {t(c.name)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-subcategory">{tx('browse.propertyType')}</Label>
                <NativeSelect
                  id="f-subcategory"
                  value={subcategory}
                  onChange={(e) => updateParams({ subcategory: e.target.value })}
                >
                  <option value="">{tx('browse.allTypes')}</option>
                  {availableSubcategories.map((s) => (
                    <option key={s.key} value={s.key}>
                      {t(s.name)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-availability">{tx('browse.availability')}</Label>
                <NativeSelect
                  id="f-availability"
                  value={availability}
                  onChange={(e) => updateParams({ availability: e.target.value })}
                >
                  <option value="">{tx('browse.anyStatus')}</option>
                  {AVAILABILITY_VALUES.filter((a) => a !== 'rented').map((a) => (
                    <option key={a} value={a}>
                      {availabilityLabel(a)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid gap-2">
              <span className="text-sm font-medium">{tx('browse.location')}</span>
              <LocationPicker
                value={location}
                onChange={(locKey) => updateParams({ location: locKey })}
                idPrefix="search-loc"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="grid gap-2">
                <Label htmlFor="f-min-rent">{tx('browse.minRent')}</Label>
                <Input
                  id="f-min-rent"
                  inputMode="numeric"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={minRent}
                  onChange={(e) => updateParams({ minRent: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-max-rent">{tx('browse.maxRent')}</Label>
                <Input
                  id="f-max-rent"
                  inputMode="numeric"
                  type="number"
                  min="0"
                  placeholder={tx('common.any')}
                  value={maxRent}
                  onChange={(e) => updateParams({ maxRent: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-bedrooms">{tx('browse.bedrooms')}</Label>
                <NativeSelect
                  id="f-bedrooms"
                  value={bedrooms}
                  onChange={(e) => updateParams({ bedrooms: e.target.value })}
                >
                  <option value="">{tx('common.any')}</option>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={String(n)}>
                      {tx('browse.bedroomsPlus', { n })}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-furnishing">{tx('browse.furnishing')}</Label>
                <NativeSelect
                  id="f-furnishing"
                  value={furnishing}
                  onChange={(e) => updateParams({ furnishing: e.target.value })}
                >
                  <option value="">{tx('common.any')}</option>
                  {FURNISHING_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tx(o.label)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-tenant">{tx('browse.tenantType')}</Label>
                <NativeSelect
                  id="f-tenant"
                  value={tenantType}
                  onChange={(e) => updateParams({ tenantType: e.target.value })}
                >
                  <option value="">{tx('common.any')}</option>
                  {TENANT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tx(o.label)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-gender">{tx('browse.gender')}</Label>
                <NativeSelect
                  id="f-gender"
                  value={gender}
                  onChange={(e) => updateParams({ gender: e.target.value })}
                >
                  <option value="">{tx('common.any')}</option>
                  <option value="male">{tx('browse.male')}</option>
                  <option value="female">{tx('browse.female')}</option>
                </NativeSelect>
              </div>
            </div>

            {activeCount > 0 && (
              <div className="flex justify-end">
                <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
                  <X className="size-4" aria-hidden /> {tx('common.clearFilters')}
                </Button>
              </div>
            )}
          </section>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span aria-live="polite" className="font-medium">
          {isLoading
            ? tx('browse.loadingListings')
            : total === 1
              ? tx('browse.foundOne')
              : tx('browse.found', { count: total })}
        </span>
        {activeCount > 0 && !filtersOpen && (
          <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
            <X className="size-4" aria-hidden /> {tx('common.clearFilters')}
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          {error.details?.[0]?.message || error.message || tx('browse.loadError')}
        </Alert>
      )}

      {!isLoading && !error && data?.items.length === 0 && (
        <EmptyState
          icon={SearchX}
          title={tx('browse.emptyTitle')}
          action={
            activeCount > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={clearAll}>
                {tx('common.clearFilters')}
              </Button>
            )
          }
        >
          {tx('browse.emptyText')}
        </EmptyState>
      )}

      {isLoading && (
        <ListingGrid>
          {Array.from({ length: 8 }, (_, i) => (
            <ListingCardSkeleton key={i} />
          ))}
        </ListingGrid>
      )}

      {data?.items.length > 0 && (
        <ListingGrid>
          {data.items.map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </ListingGrid>
      )}

      {pages > 1 && (
        <nav
          aria-label={tx('browse.pages')}
          className="flex items-center justify-between gap-3 text-sm sm:justify-center"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: page - 1 > 1 ? String(page - 1) : '' })}
          >
            {tx('common.previous')}
          </Button>
          <span>{tx('common.pageOf', { page, pages })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => updateParams({ page: String(page + 1) })}
          >
            {tx('common.next')}
          </Button>
        </nav>
      )}
    </div>
  );
}
