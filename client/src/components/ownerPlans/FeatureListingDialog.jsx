import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { Rocket } from 'lucide-react';
import { FEATURED_PLANS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/feedback';
import { api } from '@/lib/api';
import { goToCheckout } from '@/lib/ownerPlans';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/formatters';
import { msg, translateText } from '@/i18n';

/** Pick a featured add-on for one listing and pay for it. */
export function FeatureListingDialog({ listing, onClose }) {
  const navigate = useNavigate();
  const [plan, setPlan] = useState('popular');
  const [error, setError] = useState('');
  const buy = useMutation({
    mutationFn: () =>
      api(`/owner/listings/${listing.id}/feature`, { method: 'POST', body: { plan } }),
    onSuccess: (res) => goToCheckout(res.gatewayUrl, navigate),
    onError: (err) => setError(err.message),
  });
  const chosen = FEATURED_PLANS.find((p) => p.slug === plan);

  return (
    <Dialog
      open={Boolean(listing)}
      onClose={onClose}
      title={msg('Boost this listing')}
      description={listing?.title}
    >
      {listing && (
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            {msg(
              'Featured listings appear first in search with a “Featured” badge. This is separate from your owner plan.',
            )}
            {listing.featuredUntil &&
              ` Already featured until ${formatDate(listing.featuredUntil)}: a new boost starts after that.`}
          </p>
          <div
            role="radiogroup"
            aria-label={msg('Featured plan')}
            className="grid gap-2 sm:grid-cols-3"
          >
            {FEATURED_PLANS.map((p) => (
              <button
                key={p.slug}
                type="button"
                role="radio"
                aria-checked={plan === p.slug}
                onClick={() => setPlan(p.slug)}
                className={cn(
                  'grid gap-0.5 rounded-xl border p-3 text-left transition-colors',
                  plan === p.slug
                    ? 'border-primary bg-accent ring-2 ring-primary/20'
                    : 'hover:border-primary/40',
                )}
              >
                <span className="font-semibold">{translateText(p.name)}</span>
                <span className="text-xs text-muted-foreground">
                  {msg('{durationDays} days', { durationDays: p.durationDays })}
                </span>
                <span className="text-lg font-bold text-primary">৳{p.priceBdt}</span>
              </button>
            ))}
          </div>
          {error && <Alert variant="destructive">{error}</Alert>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>
              {msg('Cancel')}
            </Button>
            <Button disabled={buy.isPending} onClick={() => buy.mutate()}>
              {buy.isPending ? <Spinner /> : <Rocket aria-hidden />}{' '}
              {msg('Pay ৳{priceBdt} and boost', { priceBdt: chosen.priceBdt })}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
