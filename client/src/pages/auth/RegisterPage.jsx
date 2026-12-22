import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Mail, Smartphone } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { registerSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/utils';

const SIGN_UP_METHODS = [
  { value: 'email', label: 'Email', icon: Mail },
  { value: 'phone', label: 'Mobile Number', icon: Smartphone },
];

const ACCOUNT_TYPES = [
  {
    value: 'user',
    title: 'I am looking for a property',
    text: 'Browse, unlock contact details, request visits.',
  },
  {
    value: 'owner',
    title: 'I want to list a property',
    text: 'Publish listings and receive visit requests.',
  },
];

export default function RegisterPage() {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(registerSchema), defaultValues: { accountType: 'user' } });
  const accountType = watch('accountType');
  // Sign up with one identifier at a time. The hidden one is emptied so only the chosen one is sent.
  const [method, setMethod] = useState('email');
  const chooseMethod = (next) => {
    if (next === method) return;
    const hidden = next === 'email' ? 'phone' : 'email';
    setValue(hidden, '');
    clearErrors([hidden, 'email', 'phone', 'root']);
    setMethod(next);
  };
  const onMethodKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = method === 'email' ? 'phone' : 'email';
    chooseMethod(next);
    document.getElementById(`signup-method-${next}`)?.focus();
  };

  const onSubmit = async (values) => {
    const body = {
      name: values.name,
      password: values.password,
      accountType: values.accountType,
      ...(method === 'email' && values.email ? { email: values.email } : {}),
      ...(method === 'phone' && values.phone ? { phone: values.phone } : {}),
    };
    try {
      const data = await api('/auth/register', { method: 'POST', body, auth: false });
      if (data.next === 'verify_phone') {
        navigate('/verify-phone', {
          state: { phone: data.user?.phone || values.phone, justSent: true },
        });
        return;
      }
      navigate('/verify-email', {
        replace: true,
        state: {
          email: data.user?.email || values.email,
          justSent: true,
          devVerifyUrl: data.verification?.devVerifyUrl || '',
        },
      });
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <AuthCard
      title="Create your account"
      description="Sign up with your email address or your mobile number."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Account type</legend>
          {ACCOUNT_TYPES.map((t) => (
            <label
              key={t.value}
              className={cn(
                'flex cursor-pointer gap-3 rounded-lg border p-3 text-sm',
                accountType === t.value && 'border-primary bg-accent',
              )}
            >
              <input
                type="radio"
                value={t.value}
                {...register('accountType')}
                className="mt-1 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-medium">{t.title}</span>
                <span className="text-muted-foreground">{t.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <FormField
          id="name"
          label="Full name"
          autoComplete="name"
          placeholder="e.g. Rahim Ahmed"
          registration={register('name')}
          error={errors.name?.message}
        />
        <div className="grid gap-3">
          <div
            role="tablist"
            aria-label="Sign up with"
            className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/70 p-1"
          >
            {SIGN_UP_METHODS.map(({ value, label, icon: Icon }) => {
              const active = method === value;
              return (
                <button
                  key={value}
                  id={`signup-method-${value}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="signup-identifier"
                  tabIndex={active ? 0 : -1}
                  onClick={() => chooseMethod(value)}
                  onKeyDown={onMethodKey}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-[color,background-color,box-shadow] duration-150',
                    active
                      ? 'bg-card text-foreground shadow-soft'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden /> {label}
                </button>
              );
            })}
          </div>
          <div
            id="signup-identifier"
            role="tabpanel"
            aria-labelledby={`signup-method-${method}`}
            key={method}
            className="animate-in duration-150 fade-in"
          >
            {method === 'email' ? (
              <FormField
                id="email"
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="e.g. name@example.com"
                hint="We will send a link to confirm your email."
                registration={register('email')}
                error={errors.email?.message}
              />
            ) : (
              <FormField
                id="phone"
                label="Mobile number"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="e.g. 017XXXXXXXX"
                hint="We will send a one-time code (OTP) by SMS."
                registration={register('phone')}
                error={errors.phone?.message}
              />
            )}
          </div>
        </div>
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="e.g. ToLet@2026"
          hint="At least 8 characters, with a letter and a number."
          registration={register('password')}
          error={errors.password?.message}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  );
}
