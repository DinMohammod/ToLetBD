import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { msg } from '@/i18n';

const VERIF_BADGE = {
  approved: { variant: 'free', label: msg('Approved') },
  pending: { variant: 'locked', label: msg('Pending') },
  not_submitted: { variant: 'danger', label: msg('Not Submitted') },
};

/** Displays a checklist banner until Normal Phone, WhatsApp Phone, and Owner Verification are all complete. */
export function OwnerEligibilityBanner({ eligibility: passed }) {
  const { data: fetched } = useQuery({
    queryKey: ['owner-eligibility'],
    queryFn: () => api('/owner/listings/eligibility'),
    enabled: passed === undefined,
  });
  const data = passed ?? fetched;
  if (!data || data.eligible) return null;

  const verif = VERIF_BADGE[data.verificationStatus] ?? VERIF_BADGE.not_submitted;
  const needsPhone = !data.hasContactPhone || !data.hasWhatsappPhone;
  const needsVerification = data.verificationStatus !== 'approved';

  return (
    <Card className="border-warning/40 bg-warning/5">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="size-5 shrink-0 text-[oklch(0.5_0.12_60)]" aria-hidden />
          {msg('Complete your owner setup before creating a listing')}
        </CardTitle>
        <CardDescription>
          {msg(
            'Please add both your Normal and WhatsApp phone numbers and complete Owner Verification before creating or publishing a listing.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ul className="grid gap-2 text-sm">
          <li className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
            <span className="font-medium">{msg('Normal Phone Number')}</span>
            <Badge variant={data.hasContactPhone ? 'free' : 'danger'}>
              {data.hasContactPhone ? msg('Added') : msg('Missing')}
            </Badge>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
            <span className="font-medium">{msg('WhatsApp Number')}</span>
            <Badge variant={data.hasWhatsappPhone ? 'free' : 'danger'}>
              {data.hasWhatsappPhone ? msg('Added') : msg('Missing')}
            </Badge>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
            <span className="font-medium">{msg('Owner Verification')}</span>
            <Badge variant={verif.variant}>{verif.label}</Badge>
          </li>
        </ul>

        <div className="flex flex-wrap gap-2">
          {needsPhone && (
            <Button asChild size="sm">
              <Link to="/account#owner-contact">{msg('Update contact numbers')}</Link>
            </Button>
          )}
          {needsVerification && (
            <Button asChild size="sm" variant={needsPhone ? 'outline' : 'default'}>
              <Link to="/owner/verification">{msg('Complete verification')}</Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
