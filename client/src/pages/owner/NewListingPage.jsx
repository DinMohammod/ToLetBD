import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { CatalogGrid } from '@/components/CatalogGrid';
import { OwnerEligibilityBanner } from '@/components/owner/OwnerEligibilityBanner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/feedback';
import { api } from '@/lib/api';
import { iconFor, priceUnitLabel, t, useSubcategoryForm } from '@/lib/catalog';
import { msg } from '@/i18n';

/** Step 0: pick the property type. The draft is created only when the owner presses Start. */
export default function NewListingPage() {
  const [params] = useSearchParams();
  const type = params.get('type');
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const { data } = useSubcategoryForm(type);
  const { data: eligibility, isLoading: checkingEligibility } = useQuery({
    queryKey: ['owner-eligibility'],
    queryFn: () => api('/owner/listings/eligibility'),
  });

  const blocked = Boolean(eligibility && !eligibility.eligible);

  const create = useMutation({
    mutationFn: () => api('/owner/listings', { method: 'POST', body: { subcategoryKey: type } }),
    onSuccess: (res) => navigate(`/owner/listings/${res.listing.id}/edit`, { replace: true }),
    onError: (err) => setError(err.message),
  });

  if (checkingEligibility) return <LoadingState />;

  if (!type) {
    return (
      <div className="grid gap-6">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">{msg('What are you listing?')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {msg('Pick the type that fits best.')}
          </p>
        </div>
        <OwnerEligibilityBanner eligibility={eligibility} />
        {!blocked && <CatalogGrid linkTo={(sub) => `/owner/listings/new?type=${sub.key}`} />}
      </div>
    );
  }

  const Icon = iconFor(data?.subcategory.icon);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-5">
      <Link
        to="/owner/listings/new"
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('Pick another type')}
      </Link>
      <OwnerEligibilityBanner eligibility={eligibility} />
      {data && (
        <div className="grid gap-4 rounded-xl border p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-6" aria-hidden />
            </span>
            <div>
              <h1 className="text-lg font-semibold sm:text-xl">
                {msg('New {t} listing', { t: t(data.subcategory.name) })}
              </h1>
              <p className="text-sm text-muted-foreground">
                {msg('Rent')} {data.subcategory.priceUnits.map(priceUnitLabel).join(' or ')}
              </p>
            </div>
          </div>
          <ol className="grid list-decimal gap-1 pl-5 text-sm text-muted-foreground">
            <li>{msg('Title, rent and area')}</li>
            <li>{msg('Property details')}</li>
            <li>{msg('Photos (at least one)')}</li>
            <li>{msg('Two contact numbers, exact address and map pin. These stay locked.')}</li>
            <li>{msg('Send for review')}</li>
          </ol>
          <p className="text-sm text-muted-foreground">
            {msg('Your work is saved as a draft at each step.')}
          </p>
          {error && <Alert variant="destructive">{error}</Alert>}
          <Button onClick={() => create.mutate()} disabled={blocked || create.isPending}>
            {create.isPending ? msg('Starting...') : msg('Start')}
          </Button>
        </div>
      )}
    </div>
  );
}
