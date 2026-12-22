import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import QRCode from 'qrcode';
import { z } from 'zod';
import { totpCodeSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { homePathFor, useAuth } from '@/auth/context';
import { api } from '@/lib/api';
import { msg } from '@/i18n';

const schema = z.object({ code: totpCodeSchema });

/** Admin second sign-in step: first-time setup of an authenticator app, or entering its current code. */
/** Draws the setup key as a QR code in the browser; the secret is never sent anywhere else. */
function SetupQrCode({ value }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, { width: 200, margin: 1 })
      .then((url) => active && setSrc(url))
      .catch(() => active && setSrc(''));
    return () => {
      active = false;
    };
  }, [value]);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={msg('QR code to scan with your authenticator app')}
      width={200}
      height={200}
      className="mx-auto rounded-lg border bg-white p-2"
    />
  );
}

export default function TwoFactorPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { startSession } = useAuth();
  const { challengeToken, mode } = location.state || {};
  const [setup, setSetup] = useState(null);
  const [setupError, setSetupError] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (mode !== 'setup' || !challengeToken) return;
    api('/auth/2fa/setup', { method: 'POST', body: { challengeToken }, auth: false })
      .then(setSetup)
      .catch((err) => setSetupError(err.message));
  }, [mode, challengeToken]);

  if (!challengeToken) return <Navigate to="/login" replace />;

  const onSubmit = async ({ code }) => {
    try {
      const path = mode === 'setup' ? '/auth/2fa/enable' : '/auth/2fa/verify';
      const data = await api(path, { method: 'POST', body: { challengeToken, code }, auth: false });
      startSession(data);
      navigate(homePathFor(data.user), { replace: true });
    } catch (err) {
      setError('code', { message: err.message });
    }
  };

  return (
    <AuthCard
      title={mode === 'setup' ? 'Set up two-factor sign-in' : msg('Two-factor sign-in')}
      description={
        mode === 'setup'
          ? msg(
              'Admin accounts need an authenticator app (Google Authenticator, Microsoft Authenticator or similar).',
            )
          : msg('Enter the 6-digit code from your authenticator app.')
      }
      footer={
        <Link to="/login?as=admin" className="font-medium text-primary hover:underline">
          {msg('Back to Admin Sign In')}
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {setupError && <Alert variant="destructive">{setupError}</Alert>}
        {mode === 'setup' && setup && (
          <div className="grid gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
            <p>
              {msg('1. Open Google Authenticator (or a similar app) on your phone, tap')}{' '}
              <strong>+</strong>
              {msg('and scan this QR code:')}
            </p>
            <SetupQrCode value={setup.otpauthUrl} />
            <p className="text-muted-foreground">
              {msg("Can't scan it? Add the account with this key instead:")}
            </p>
            <code className="rounded bg-background px-2 py-1 font-mono text-base tracking-wider break-all">
              {setup.secret}
            </code>
            <p>
              {msg('On a phone you can also')}
              <a href={setup.otpauthUrl} className="font-medium text-primary underline">
                {msg('open it in your authenticator app')}
              </a>
              .
            </p>
            <p>{msg('2. Enter the 6-digit code the app shows.')}</p>
          </div>
        )}
        <FormField
          id="code"
          label={msg('Authenticator code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder={msg('6-digit code')}
          maxLength={6}
          registration={register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting || (mode === 'setup' && !setup)}>
          {isSubmitting ? msg('Checking...') : msg('Continue')}
        </Button>
      </form>
    </AuthCard>
  );
}
