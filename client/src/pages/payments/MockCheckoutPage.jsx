import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AuthCard } from '@/components/layout/AppLayout';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { placeName } from '@/lib/listings';
import { formatPrice } from '@/lib/formatters';
import { msg } from '@/i18n';

/** Development checkout page shown when PAYMENT_PROVIDER=mock (never enabled in production). */
export default function MockCheckoutPage() {
  const { tranId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState('');

  const {
    data,
    isLoading,
    error: loadError,
  } = useQuery({
    queryKey: ['mock-payment', tranId],
    queryFn: () => api(`/payments/mock/${encodeURIComponent(tranId)}`),
    select: (d) => d.payment,
    retry: 0,
  });

  const complete = useMutation({
    mutationFn: (outcome) =>
      api(`/payments/mock/${encodeURIComponent(tranId)}/complete`, {
        method: 'POST',
        body: { outcome },
      }),
    onSuccess: (res, outcome) => {
      const qs = outcome === 'success' ? 'success' : outcome;
      if (res.kind === 'subscription') {
        queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
        navigate(`/dashboard?payment=${qs}#wallet`, { replace: true });
        return;
      }
      if (res.kind === 'category_pack') {
        queryClient.invalidateQueries({ queryKey: ['user-dashboard'] });
        navigate(`/dashboard?payment=${qs}`, { replace: true });
        return;
      }
      if (res.kind === 'owner_subscription' || res.kind === 'featured') {
        queryClient.invalidateQueries({ queryKey: ['my-owner-plan'] });
        queryClient.invalidateQueries({ queryKey: ['my-listings'] });
        const to = res.kind === 'featured' ? '/owner/listings' : '/owner/subscription';
        navigate(`${to}?payment=${qs}`, { replace: true });
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['listing', res.listingId] });
      queryClient.invalidateQueries({ queryKey: ['my-unlocks'] });
      navigate(
        `/listings/${res.listingId}?payment=${outcome === 'success' ? 'success' : outcome}`,
        {
          replace: true,
        },
      );
    },
    onError: (err) => setError(err.message),
  });

  if (isLoading) {
    return (
      <AuthCard title={msg('Mock checkout')} description={msg('Loading payment details...')}>
        <p className="text-sm text-muted-foreground">{msg('Please wait...')}</p>
      </AuthCard>
    );
  }

  if (loadError || !data) {
    return (
      <AuthCard title={msg('Checkout unavailable')}>
        <div className="grid gap-4">
          <Alert variant="destructive">{loadError?.message || msg('Payment not found.')}</Alert>
          <Button asChild variant="outline">
            <Link to="/listings">{msg('Back to listings')}</Link>
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={msg('Test payment checkout')}
      description={msg('Development mode (PAYMENT_PROVIDER=mock). No real money is charged.')}
    >
      <div className="grid gap-4">
        <div className="grid gap-1 rounded-lg border bg-muted/30 p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{data.listingTitle}</span>
            <Badge variant="secondary">{data.status}</Badge>
          </div>
          {data.location?.length > 0 && (
            <p className="text-xs text-muted-foreground">{placeName(data.location)}</p>
          )}
          <p className="mt-2 text-lg font-bold text-primary">{formatPrice(data.amountBdt)}</p>
          <p className="font-mono text-xs text-muted-foreground">
            {msg('Ref: {tranId}', { tranId: data.tranId })}
          </p>
        </div>

        {error && <Alert variant="destructive">{error}</Alert>}

        {data.status === 'paid' ? (
          <Button asChild>
            {data.kind === 'category_pack' ? (
              <Link to="/dashboard">{msg('Open your dashboard')}</Link>
            ) : data.kind === 'owner_subscription' ? (
              <Link to="/owner/subscription">{msg('Open your plan')}</Link>
            ) : data.kind === 'featured' ? (
              <Link to="/owner/listings">{msg('Back to my listings')}</Link>
            ) : data.kind === 'subscription' ? (
              <Link to="/dashboard#wallet">{msg('Open your credit wallet')}</Link>
            ) : (
              <Link to={`/listings/${data.listingId}`}>{msg('View unlocked listing')}</Link>
            )}
          </Button>
        ) : (
          <div className="grid gap-2">
            <Button
              type="button"
              disabled={complete.isPending}
              onClick={() => complete.mutate('success')}
            >
              {complete.isPending
                ? msg('Processing...')
                : msg('Pay {price} (Success)', { price: formatPrice(data.amountBdt) })}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={complete.isPending}
              onClick={() => complete.mutate('failed')}
            >
              {msg('Simulate failure')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={complete.isPending}
              onClick={() => complete.mutate('cancelled')}
            >
              {msg('Cancel')}
            </Button>
          </div>
        )}
      </div>
    </AuthCard>
  );
}
