import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useState } from 'react';
import { ArrowLeft, Building2, ShieldCheck, UserRound } from 'lucide-react';
import { ERROR_CODES, loginFormSchema, parseIdentifier } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/auth/context';
import { cn } from '@/lib/utils';
import { ApiError, api, applyFieldErrors } from '@/lib/api';
import { useI18n, msg } from '@/i18n';

const ROLE_COPY = {
  user: {
    tab: 'auth.tabUser',
    title: 'auth.userTitle',
    subtitle: 'auth.userSubtitle',
    button: 'auth.userButton',
    home: '/dashboard',
  },
  owner: {
    tab: 'auth.tabOwner',
    title: 'auth.ownerTitle',
    subtitle: 'auth.ownerSubtitle',
    button: 'auth.ownerButton',
    home: '/owner',
  },
};

/** User / Owner switch at the top of the Sign In card. Admins have their own sign-in. */
function RoleTabs({ role, onChange }) {
  const { t } = useI18n();
  const tabs = [
    { key: 'user', label: t('auth.tabUser'), hint: t('auth.tabUserHint'), icon: UserRound },
    { key: 'owner', label: t('auth.tabOwner'), hint: t('auth.tabOwnerHint'), icon: Building2 },
  ];
  return (
    <div
      role="tablist"
      aria-label={t('auth.signInAs')}
      className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/60 p-1"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onChange(role === 'user' ? 'owner' : 'user');
        }
      }}
    >
      {tabs.map(({ key, label, hint, icon: Icon }) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={`signin-${key}`}
          aria-selected={role === key}
          tabIndex={role === key ? 0 : -1}
          onClick={() => onChange(key)}
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors duration-150',
            role === key
              ? 'bg-card text-primary shadow-soft'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span className="flex items-center gap-1.5">
            <Icon className="size-4" aria-hidden /> {msg('{label} Sign In', { label })}
          </span>
          <span className="text-xs font-normal text-muted-foreground">{hint}</span>
        </button>
      ))}
    </div>
  );
}

export default function LoginPage({ adminOnly = false } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { startSession } = useAuth();
  const notice = location.state?.notice;
  // /admin/login and /login?as=admin are Admin Sign In mode: same form, server accepts admin accounts only.
  const [searchParams, setSearchParams] = useSearchParams();
  const adminMode = adminOnly || searchParams.get('as') === 'admin';
  // /login?role=owner opens the Owner tab; anything else opens the User tab.
  const role = searchParams.get('role') === 'owner' ? 'owner' : 'user';
  const copy = ROLE_COPY[role];
  const { t } = useI18n();
  // After a wrong-tab error: which tab the account belongs on (offered as a one-click switch).
  const [switchTo, setSwitchTo] = useState(null);
  const [useAdminLink, setUseAdminLink] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
    clearErrors,
  } = useForm({ resolver: zodResolver(loginFormSchema) });

  const chooseRole = (next) => {
    if (next === role) return;
    clearErrors();
    setSwitchTo(null);
    setUseAdminLink(false);
    const params = new URLSearchParams(searchParams);
    if (next === 'owner') params.set('role', 'owner');
    else params.delete('role');
    setSearchParams(params, { replace: true, state: location.state });
  };

  const onSubmit = async (values) => {
    try {
      setSwitchTo(null);
      setUseAdminLink(false);
      // The server checks the account really is of the chosen kind (or an admin, for Admin Sign In).
      const body = adminMode ? { ...values, adminOnly: true } : { ...values, expectedRole: role };
      const data = await api('/auth/login', { method: 'POST', body, auth: false });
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
      navigate(adminMode ? '/admin' : location.state?.from || ROLE_COPY[role].home, {
        replace: true,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === ERROR_CODES.EMAIL_NOT_VERIFIED) {
        const parsed = parseIdentifier(values.identifier);
        navigate('/verify-email', {
          state: { email: parsed?.type === 'email' ? parsed.value : '' },
        });
        return;
      }
      if (err instanceof ApiError && err.code === ERROR_CODES.USE_ADMIN_SIGN_IN)
        setUseAdminLink(true);
      if (err instanceof ApiError && err.code === ERROR_CODES.WRONG_ACCOUNT_TYPE) {
        setSwitchTo(role === 'user' ? 'owner' : 'user');
      }
      if (!applyFieldErrors(err, setError)) {
        setError('root', { message: err.message });
      }
    }
  };

  const footer = adminMode ? (
    <Link
      to="/login"
      onClick={() => clearErrors()}
      className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden /> {msg('Back to User / Owner Sign In')}
    </Link>
  ) : (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
      <span>
        {msg('New here?')}
        <Link to="/register" className="font-medium text-primary hover:underline">
          {msg('Create an account')}
        </Link>
      </span>
      <span aria-hidden className="text-border">
        |
      </span>
      <Link
        to="/login?as=admin"
        onClick={() => clearErrors()}
        className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors duration-150 hover:text-primary"
      >
        <ShieldCheck className="size-4" aria-hidden /> {msg('Admin Sign In')}
      </Link>
    </div>
  );

  return (
    <AuthCard
      title={adminMode ? msg('Admin Sign In') : t(copy.title)}
      description={
        adminMode
          ? msg('For ToLetBD administrators. You will be asked for your authenticator code next.')
          : t(copy.subtitle)
      }
      badge={
        adminMode ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-foreground px-2.5 py-0.5 text-xs font-semibold text-background">
            <ShieldCheck className="size-3.5" aria-hidden /> {msg('Admin access only')}
          </span>
        ) : null
      }
      footer={footer}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {!adminMode && <RoleTabs role={role} onChange={chooseRole} />}
        {notice && <Alert variant="success">{notice}</Alert>}
        {errors.root && (
          <Alert variant="destructive">
            <span>{errors.root.message}</span>
            {switchTo && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2 flex bg-card"
                onClick={() => chooseRole(switchTo)}
              >
                {msg('Switch to {t} Sign In', { t: t(ROLE_COPY[switchTo].tab) })}
              </Button>
            )}
            {useAdminLink && (
              <Link to="/login?as=admin" className="mt-1 block font-medium underline">
                {msg('Go to Admin Sign In')}
              </Link>
            )}
          </Alert>
        )}
        <FormField
          id="identifier"
          label={t('auth.identifier')}
          type="text"
          autoComplete="username"
          placeholder={t('auth.identifierPlaceholder')}
          registration={register('identifier')}
          error={errors.identifier?.message}
        />
        <FormField
          id="password"
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          placeholder={t('auth.passwordPlaceholder')}
          registration={register('password')}
          error={errors.password?.message}
        />
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-primary hover:underline">
            {t('auth.forgot')}
          </Link>
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('auth.signingIn') : adminMode ? t('common.signIn') : t(copy.button)}
        </Button>
      </form>
    </AuthCard>
  );
}
