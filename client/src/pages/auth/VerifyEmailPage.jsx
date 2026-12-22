import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router';
import { verifyEmailSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { homePathFor, useAuth } from '@/auth/context';
import { api, applyFieldErrors } from '@/lib/api';
import { CodeStatus } from './CodeStatus';
import { CODE_EXPIRES_SECONDS, RESEND_COOLDOWN_SECONDS, useCooldown } from './useCooldown';
import { msg } from '@/i18n';

/**
 * Sign-up step 2: enter the 6-digit code emailed at sign-up. Confirming it signs the person in.
 * Reached from sign-up (code just sent) or from sign-in when the email is not confirmed yet.
 */
export default function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { startSession } = useAuth();
  const sent = location.state?.verification;
  const justSent = Boolean(sent);

  const [expiresIn, setExpiresIn] = useCooldown(
    justSent ? (sent.expiresInSeconds ?? CODE_EXPIRES_SECONDS) : 0,
  );
  const [cooldown, setCooldown] = useCooldown(
    justSent ? (sent.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS) : 0,
  );
  const [devCode, setDevCode] = useState(sent?.devCode || '');
  const [info, setInfo] = useState(
    justSent ? msg('We emailed you a 6-digit code. Check your inbox and spam folder.') : '',
  );
  const [resending, setResending] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    getValues,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { email: location.state?.email || '', code: '' },
  });

  const resend = async () => {
    clearErrors('root');
    if (!(await trigger('email'))) return;
    setResending(true);
    try {
      const data = await api('/auth/email/resend', {
        method: 'POST',
        body: { email: getValues('email') },
        auth: false,
      });
      const v = data.verification || {};
      setCooldown(v.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
      setExpiresIn(v.expiresInSeconds ?? CODE_EXPIRES_SECONDS);
      setDevCode(v.devCode || '');
      setInfo(msg('If this email is waiting for confirmation, a new code is on its way.'));
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    } finally {
      setResending(false);
    }
  };

  const onSubmit = async (values) => {
    try {
      const data = await api('/auth/verify-email', { method: 'POST', body: values, auth: false });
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
      title={msg('Confirm your email')}
      description={msg('Enter the 6-digit code we emailed you to activate your account.')}
      footer={
        <>
          {msg('Already confirmed?')}
          <Link to="/login" className="font-medium text-primary hover:underline">
            {msg('Sign in')}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {info && <Alert variant="success">{info}</Alert>}
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="email"
          label={msg('Email address')}
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          registration={register('email')}
          error={errors.email?.message}
        />
        <FormField
          id="code"
          label={msg('Verification code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder={msg('6-digit code')}
          maxLength={6}
          registration={register('code')}
          error={errors.code?.message}
        />
        {justSent || expiresIn > 0 ? <CodeStatus expiresIn={expiresIn} devCode={devCode} /> : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? msg('Confirming...') : msg('Confirm email')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={resend}
          disabled={resending || cooldown > 0}
        >
          {resending
            ? msg('Sending...')
            : cooldown > 0
              ? msg('Send a new code in {cooldown}s', { cooldown })
              : justSent || expiresIn > 0
                ? msg('Send a new code')
                : msg('Send me a code')}
        </Button>
      </form>
    </AuthCard>
  );
}
