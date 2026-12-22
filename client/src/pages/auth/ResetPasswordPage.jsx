import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { resetPasswordSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';
import { CodeStatus } from './CodeStatus';
import { CODE_EXPIRES_SECONDS, RESEND_COOLDOWN_SECONDS, useCooldown } from './useCooldown';

export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const email = location.state?.email;
  const sent = location.state?.verification || {};
  const [expiresIn, setExpiresIn] = useCooldown(sent.expiresInSeconds ?? CODE_EXPIRES_SECONDS);
  const [cooldown, setCooldown] = useCooldown(sent.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
  const [devCode, setDevCode] = useState(sent.devCode || '');
  const [info, setInfo] = useState('');
  const [resending, setResending] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    values: { email, code: '', newPassword: '' },
  });

  if (!email) return <Navigate to="/forgot-password" replace />;

  const resend = async () => {
    clearErrors('root');
    setResending(true);
    try {
      const data = await api('/auth/password/forgot', {
        method: 'POST',
        body: { email },
        auth: false,
      });
      const v = data.verification || {};
      setCooldown(v.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
      setExpiresIn(v.expiresInSeconds ?? CODE_EXPIRES_SECONDS);
      setDevCode(v.devCode || '');
      setInfo('If an account uses this email, a new code is on its way.');
    } catch (err) {
      setError('root', { message: err.message });
    } finally {
      setResending(false);
    }
  };

  const onSubmit = async (values) => {
    try {
      await api('/auth/password/reset', { method: 'POST', body: values, auth: false });
      navigate('/login', { replace: true, state: { notice: 'Password updated. Please sign in.' } });
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <AuthCard
      title="Choose a new password"
      description={`If ${email} belongs to an account, we emailed it a 6-digit reset code.`}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {info && <Alert variant="success">{info}</Alert>}
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="code"
          label="Reset code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6-digit code"
          maxLength={6}
          registration={register('code')}
          error={errors.code?.message}
        />
        <CodeStatus expiresIn={expiresIn} devCode={devCode} />
        <FormField
          id="newPassword"
          label="New password"
          type="password"
          autoComplete="new-password"
          placeholder="e.g. ToLet@2026"
          hint="At least 8 characters, with a letter and a number."
          registration={register('newPassword')}
          error={errors.newPassword?.message}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : 'Save new password'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={resend}
          disabled={resending || cooldown > 0}
        >
          {resending
            ? 'Sending...'
            : cooldown > 0
              ? `Send a new code in ${cooldown}s`
              : 'Send a new code'}
        </Button>
      </form>
    </AuthCard>
  );
}
