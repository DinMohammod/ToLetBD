import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { resendEmailSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';
import { useCooldown } from './useCooldown';

const SENT_MESSAGE =
  'A confirmation email has been sent to your email address. Please confirm your email to complete your account.';
const VERIFIED_MESSAGE = 'Email confirmed! You can now sign in to your account.';

function toRelativeVerifyPath(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '';
  }
}

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const token = params.get('token');
  const justSent = Boolean(location.state?.justSent);
  const initialEmail = location.state?.email || '';

  const startedRef = useRef(false);
  const [status, setStatus] = useState(token ? 'verifying' : 'idle');
  const [verifyError, setVerifyError] = useState('');
  const [resendInfo, setResendInfo] = useState('');
  const [devVerifyUrl, setDevVerifyUrl] = useState(location.state?.devVerifyUrl || '');
  const [cooldown, setCooldown] = useCooldown(!token && justSent ? 60 : 0);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resendEmailSchema),
    defaultValues: { email: initialEmail },
  });

  useEffect(() => {
    if (!token || startedRef.current) return;
    startedRef.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token }, auth: false })
      .then(() => {
        navigate('/login', { replace: true, state: { notice: VERIFIED_MESSAGE } });
      })
      .catch((err) => {
        setVerifyError(
          err.message ||
            'This verification link is invalid or has expired. Please request a new confirmation email.',
        );
        setStatus('error');
      });
  }, [navigate, token]);

  const onResend = async (values) => {
    setResendInfo('');
    try {
      const data = await api('/auth/email/resend', { method: 'POST', body: values, auth: false });
      setCooldown(data.verification?.cooldownSeconds ?? 60);
      setResendInfo(data.message || SENT_MESSAGE);
      if (data.verification?.devVerifyUrl) setDevVerifyUrl(data.verification.devVerifyUrl);
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  if (status === 'verifying') {
    return (
      <AuthCard title="Confirm your email" description="Please wait a moment.">
        <p className="text-sm text-muted-foreground">Verifying your email...</p>
      </AuthCard>
    );
  }

  if (status === 'verified') {
    return (
      <AuthCard title="Email verified" description="Your account is ready.">
        <div className="grid gap-4">
          <Alert variant="success">{VERIFIED_MESSAGE}</Alert>
          <Button asChild>
            <Link to="/login" state={{ notice: VERIFIED_MESSAGE }}>
              Sign in
            </Link>
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Confirm your email"
      description={
        status === 'error'
          ? 'Request a new confirmation link below.'
          : 'Check your inbox for a confirmation link.'
      }
      footer={
        <>
          Already verified?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onResend)} className="grid gap-4" noValidate>
        {status === 'error' && <Alert variant="destructive">{verifyError}</Alert>}
        {!token && justSent && !resendInfo && <Alert variant="success">{SENT_MESSAGE}</Alert>}
        {resendInfo && <Alert variant="success">{resendInfo}</Alert>}
        {!token && devVerifyUrl && toRelativeVerifyPath(devVerifyUrl) && (
          <Alert>
            Dev mode (MAIL_PROVIDER=console): no real email was sent. Configure SMTP in server/.env
            for real inbox delivery, or{' '}
            <Link to={toRelativeVerifyPath(devVerifyUrl)} className="font-medium underline">
              confirm your email now
            </Link>
            .
          </Alert>
        )}
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          registration={register('email')}
          error={errors.email?.message}
        />
        <Button
          type="submit"
          variant={status === 'error' ? 'default' : 'outline'}
          disabled={isSubmitting || cooldown > 0}
        >
          {isSubmitting
            ? 'Sending...'
            : cooldown > 0
              ? `Resend confirmation email in ${cooldown}s`
              : 'Resend confirmation email'}
        </Button>
      </form>
    </AuthCard>
  );
}
