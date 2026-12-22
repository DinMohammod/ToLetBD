import { useState } from 'react';
import { Link } from 'react-router';
import { Ban, Flag, Home, ShieldCheck, Unlock } from 'lucide-react';
import { POSTER_TYPE_LABELS } from '@pp/shared';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/feedback';

const Tip = ({ icon: Icon, tone = 'text-primary', children }) => (
  <li className="flex items-start gap-3 rounded-xl bg-secondary/60 p-3 text-sm">
    <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden />
    <span>{children}</span>
  </li>
);

/** Shown before every unlock. The final button stays off until the renter ticks the box. */
export function SafetyChecklistDialog({ open, onClose, onConfirm, pending, priceLabel, postedBy }) {
  const [agreed, setAgreed] = useState(false);
  const close = () => {
    setAgreed(false);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Before you unlock: stay safe"
      description="A quick check that protects you from fake listings and advance-payment scams."
    >
      <ul className="grid gap-2">
        <Tip icon={Ban} tone="text-destructive">
          <strong>Never send advance rent or a &quot;booking fee&quot;</strong> before you have
          visited the property in person.
        </Tip>
        <Tip icon={Home}>
          After unlocking, check the <strong>house nameplate</strong> photo, the{' '}
          <strong>exact address</strong> and who posted it
          {postedBy ? (
            <>
              {' '}
              (this one says <strong>{POSTER_TYPE_LABELS[postedBy]}</strong>)
            </>
          ) : null}
          . Make sure they match what you see on your visit.
        </Tip>
        <Tip icon={Flag} tone="text-warning">
          Fake listing, wrong information or already rented? Tell us through the{' '}
          <Link to="/complaints" className="font-medium text-primary hover:underline">
            Complaint box
          </Link>
          .
        </Tip>
      </ul>
      <CheckboxField
        id="safety-agree"
        label="I understand these safety guidelines"
        checked={agreed}
        onChange={(e) => setAgreed(e.target.checked)}
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={close}>
          Not now
        </Button>
        <Button type="button" disabled={!agreed || pending} onClick={onConfirm}>
          {pending ? <Spinner /> : <Unlock aria-hidden />}
          {pending
            ? 'Starting checkout...'
            : `Confirm & Unlock${priceLabel ? ` (${priceLabel})` : ''}`}
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-success" aria-hidden /> The unlock fee only pays for
        the contact details. It is not rent or an advance.
      </p>
    </Dialog>
  );
}
