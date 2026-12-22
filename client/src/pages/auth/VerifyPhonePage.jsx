import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { maskPhone, verifyPhoneSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { homePathFor, useAuth } from '@/auth/context';
import { api, applyFieldErrors } from '@/lib/api';
import { useCooldown } from './useCooldown';
import { msg } from '@/i18n';

export default function VerifyPhonePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { startSession } = useAuth();
  const phone = location.state?.phone;
  const [cooldown, setCooldown] = useCooldown(location.state?.justSent ? 60 : 0);
  const [info, setInfo] = useState(
    location.state?.justSent ? msg('We sent a 6-digit code by SMS.') : '',
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(verifyPhoneSchema), values: { phone, code: '' } });

  if (!phone) return <Navigate to="/register" replace />;

  const resend = async () => {
    try {
      const data = await api('/auth/otp/request', {
        method: 'POST',
        body: { phone, purpose: 'verify_phone' },
        auth: false,
      });
      setCooldown(data.otp?.cooldownSeconds ?? 60);
      setInfo(msg('A new code is on its way.'));
    } catch (err) {
      setError('root', { message: err.message });
    }
  };

  const onSubmit = async (values) => {
    try {
      const data = await api('/auth/verify-phone', { method: 'POST', body: values, auth: false });
      if (data.twoFactorRequired || data.twoFactorSetupRequired) {
        navigate('/two-factor', {
          state: {
            challengeToken: data.challengeToken,
            mode: data.twoFactorRequired ? 'verify' : 'setup',
          },
        });
        return;
      }
      startSession(data);
      navigate(homePathFor(data.user), { replace: true });
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('code', { message: err.message });
    }
  };

  return (
    <AuthCard
      title={msg('Verify your phone')}
      description={msg('Enter the code sent to {maskPhone}.', { maskPhone: maskPhone(phone) })}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {info && <Alert>{info}</Alert>}
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="code"
          label={msg('Verification code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          registration={register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? msg('Verifying...') : msg('Verify')}
        </Button>
        <Button type="button" variant="outline" onClick={resend} disabled={cooldown > 0}>
          {cooldown > 0
            ? msg('Send a new code in {cooldown}s', { cooldown })
            : msg('Send a new code')}
        </Button>
      </form>
    </AuthCard>
  );
}
