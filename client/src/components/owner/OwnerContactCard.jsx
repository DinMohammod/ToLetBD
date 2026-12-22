import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { normalizeBdPhone } from '@pp/shared';
import { useAuth } from '@/auth/context';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckboxField } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/toastContext';
import { msg } from '@/i18n';

/** Allows Owners/Agents to add or update their Normal Phone and WhatsApp numbers post sign-in. */
export function OwnerContactCard({ bare = false } = {}) {
  const toast = useToast();
  const { user, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const [contactPhone, setContactPhone] = useState(user?.contactPhone ?? '');
  const [whatsappPhone, setWhatsappPhone] = useState(user?.whatsappPhone ?? '');
  const [sameAsNormal, setSameAsNormal] = useState(() =>
    Boolean(user?.contactPhone && user?.contactPhone === user?.whatsappPhone),
  );
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);

  const save = useMutation({
    mutationFn: (body) => api('/users/me/contact', { method: 'PATCH', body }),
    onSuccess: (data) => {
      updateUser(data.user);
      setContactPhone(data.user.contactPhone ?? '');
      setWhatsappPhone(data.user.whatsappPhone ?? '');
      setFeedback(null);
      toast(msg('Contact numbers saved.'));
      queryClient.invalidateQueries({ queryKey: ['owner-eligibility'] });
    },
    onError: (err) => {
      if (err.details?.length) {
        const next = {};
        for (const d of err.details) {
          if (d.path) next[d.path] = d.message;
        }
        setErrors(next);
      } else {
        setFeedback({ ok: false, text: err.message });
      }
    },
  });

  const onNormalChange = (value) => {
    setContactPhone(value);
    if (sameAsNormal) setWhatsappPhone(value);
    if (errors.contactPhone) setErrors((prev) => ({ ...prev, contactPhone: '' }));
  };

  const onWhatsappChange = (value) => {
    setWhatsappPhone(value);
    if (errors.whatsappPhone) setErrors((prev) => ({ ...prev, whatsappPhone: '' }));
  };

  const onToggleSame = (checked) => {
    setSameAsNormal(checked);
    if (checked) {
      setWhatsappPhone(contactPhone);
      setErrors((prev) => ({ ...prev, whatsappPhone: '' }));
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    setFeedback(null);
    const normNormal = normalizeBdPhone(contactPhone);
    const normWa = normalizeBdPhone(sameAsNormal ? contactPhone : whatsappPhone);
    const nextErrors = {};
    if (!normNormal) {
      nextErrors.contactPhone = msg('Enter a valid Bangladeshi mobile number (e.g., 017XXXXXXXX)');
    }
    if (!normWa) {
      nextErrors.whatsappPhone = msg('Enter a valid Bangladeshi mobile number (e.g., 017XXXXXXXX)');
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    save.mutate({ contactPhone: normNormal, whatsappPhone: normWa });
  };

  const formBody = (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="owner-contact-phone">{msg('Contact number')}</Label>
        <Input
          id="owner-contact-phone"
          inputMode="tel"
          placeholder={msg('e.g., 017XXXXXXXX')}
          value={contactPhone}
          aria-invalid={Boolean(errors.contactPhone)}
          onChange={(e) => onNormalChange(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">{msg('Renters call this number.')}</p>
        {errors.contactPhone && <p className="text-sm text-destructive">{errors.contactPhone}</p>}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="owner-whatsapp-phone">{msg('WhatsApp Number')}</Label>
        <Input
          id="owner-whatsapp-phone"
          inputMode="tel"
          placeholder={msg('e.g., 017XXXXXXXX')}
          value={sameAsNormal ? contactPhone : whatsappPhone}
          disabled={sameAsNormal}
          aria-invalid={Boolean(errors.whatsappPhone)}
          onChange={(e) => onWhatsappChange(e.target.value)}
        />
        {errors.whatsappPhone && <p className="text-sm text-destructive">{errors.whatsappPhone}</p>}
        <CheckboxField
          id="same-as-normal-phone"
          label={msg('Same as contact number')}
          checked={sameAsNormal}
          onChange={(e) => onToggleSame(e.target.checked)}
          className="mt-1"
        />
      </div>

      <Button
        type="submit"
        disabled={save.isPending}
        className="w-full sm:w-auto sm:justify-self-start"
      >
        {save.isPending ? msg('Saving...') : msg('Save contact numbers')}
      </Button>
    </>
  );
  const form = (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {feedback && <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>}
      {formBody}
    </form>
  );
  if (bare) {
    return (
      <div className="grid gap-3 rounded-xl border p-4">
        <div>
          <p className="text-sm font-medium">{msg('Numbers renters see after unlocking')}</p>
          <p className="text-xs text-muted-foreground">
            {msg(
              'Required before you can create or publish a listing. Hidden until a renter unlocks.',
            )}
          </p>
        </div>
        {form}
      </div>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Phone className="size-5 text-primary" aria-hidden /> {msg('Owner contact numbers')}
        </CardTitle>
        <CardDescription>
          {msg(
            'Required before creating or publishing a listing. Both numbers stay hidden until a renter unlocks your listing.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>{form}</CardContent>
    </Card>
  );
}
