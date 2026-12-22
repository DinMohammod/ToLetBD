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
  { value: 'newest', label: 'Newest first' },
  { value: 'rent_asc', label: 'Rent: low to high' },
  { value: 'rent_desc', label: 'Rent: high to low' },
];

const FURNISHING_OPTIONS = [
  { value: 'unfurnished', label: 'Unfurnished' },
  { value: 'semi_furnished', label: 'Semi-furnished' },
  { value: 'furnished', label: 'Furnished' },
];

const TENANT_OPTIONS = [
  { value: 'family', label: 'Family' },
  { value: 'small_family', label: 'Small family' },
  { value: 'bachelor_male', label: 'Bachelor (male)' },
  { value: 'bachelor_female', label: 'Bachelor (female)' },
  { value: 'any', label: 'Any' },
];

export default function ListingsPage() {
  const [params, setParams] = useSearchParams();
  const { data: categories = [] } = useCatalog();
  const [filtersOpen, setFiltersOpen] = useState(false);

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
      <PageHeader
        title="Browse properties"
        description="Search verified rental listings across Bangladesh by keyword, area, budget and details."
      />

      <div className="grid gap-3 rounded-2xl border bg-card p-3 shadow-soft sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={onSearchSubmit} className="flex flex-1 gap-2">
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title or description (e.g. Kandirpar, lift, flat)"
              aria-label="Search listings"
            />
            <Button type="submit">
              <Search className="size-4" aria-hidden /> Search
            </Button>
          </form>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((o) => !o)}
            >
              <SlidersHorizontal className="size-4" aria-hidden /> Filters
              {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
            </Button>
            <NativeSelect
              aria-label="Sort listings"
              className="w-44"
              value={sort}
              onChange={(e) =>
                updateParams({ sort: e.target.value === 'newest' ? '' : e.target.value })
              }
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {filtersOpen && (
          <section
            aria-label="Search filters"
            className="grid animate-in gap-4 rounded-xl border-t bg-card pt-4 duration-150 fade-in"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="f-category">Category</Label>
                <NativeSelect
                  id="f-category"
                  value={category}
                  onChange={(e) => updateParams({ category: e.target.value, subcategory: '' })}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {t(c.name)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-subcategory">Property type</Label>
                <NativeSelect
                  id="f-subcategory"
                  value={subcategory}
                  onChange={(e) => updateParams({ subcategory: e.target.value })}
                >
                  <option value="">All types</option>
                  {availableSubcategories.map((s) => (
                    <option key={s.key} value={s.key}>
                      {t(s.name)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-availability">Availability</Label>
                <NativeSelect
                  id="f-availability"
                  value={availability}
                  onChange={(e) => updateParams({ availability: e.target.value })}
                >
                  <option value="">Any status</option>
                  {AVAILABILITY_VALUES.filter((a) => a !== 'rented').map((a) => (
                    <option key={a} value={a}>
                      {availabilityLabel(a)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid gap-2">
              <span className="text-sm font-medium">Location</span>
              <LocationPicker
                value={location}
                onChange={(locKey) => updateParams({ location: locKey })}
                idPrefix="search-loc"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="grid gap-2">
                <Label htmlFor="f-min-rent">Min rent (BDT)</Label>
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
                <Label htmlFor="f-max-rent">Max rent (BDT)</Label>
                <Input
                  id="f-max-rent"
                  inputMode="numeric"
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={maxRent}
                  onChange={(e) => updateParams({ maxRent: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-bedrooms">Bedrooms</Label>
                <NativeSelect
                  id="f-bedrooms"
                  value={bedrooms}
                  onChange={(e) => updateParams({ bedrooms: e.target.value })}
                >
                  <option value="">Any</option>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={String(n)}>
                      {n}+ bedrooms
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-furnishing">Furnishing</Label>
                <NativeSelect
                  id="f-furnishing"
                  value={furnishing}
                  onChange={(e) => updateParams({ furnishing: e.target.value })}
                >
                  <option value="">Any</option>
                  {FURNISHING_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-tenant">Tenant type</Label>
                <NativeSelect
                  id="f-tenant"
                  value={tenantType}
                  onChange={(e) => updateParams({ tenantType: e.target.value })}
                >
                  <option value="">Any</option>
                  {TENANT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-gender">Gender</Label>
                <NativeSelect
                  id="f-gender"
                  value={gender}
                  onChange={(e) => updateParams({ gender: e.target.value })}
                >
                  <option value="">Any</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </NativeSelect>
              </div>
            </div>

            {activeCount > 0 && (
              <div className="flex justify-end">
                <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
                  <X className="size-4" aria-hidden /> Clear filters
                </Button>
              </div>
            )}
          </section>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span aria-live="polite" className="font-medium">
          {isLoading ? 'Loading listings...' : `${total} listing${total === 1 ? '' : 's'} found`}
        </span>
        {activeCount > 0 && !filtersOpen && (
          <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
            <X className="size-4" aria-hidden /> Clear filters
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          {error.details?.[0]?.message || error.message || 'Could not load listings.'}
        </Alert>
      )}

      {!isLoading && !error && data?.items.length === 0 && (
        <EmptyState
          icon={SearchX}
          title="No matching listings found"
          action={
            activeCount > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            )
          }
        >
          Try widening your rent range, changing the area, or clearing filters.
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
          aria-label="Pages"
          className="flex items-center justify-between gap-3 text-sm sm:justify-center"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: page - 1 > 1 ? String(page - 1) : '' })}
          >
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => updateParams({ page: String(page + 1) })}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
