import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { registerSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/utils';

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
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(registerSchema), defaultValues: { accountType: 'user' } });
  const accountType = watch('accountType');
  const onSubmit = async (values) => {
    const body = {
      name: values.name,
      email: values.email,
      password: values.password,
      accountType: values.accountType,
      ...(values.phone ? { phone: values.phone } : {}),
    };
    try {
      const data = await api('/auth/register', { method: 'POST', body, auth: false });
      navigate('/verify-email', {
        replace: true,
        state: { email: data.user?.email || values.email, verification: data.verification || {} },
      });
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <AuthCard
      title="Create your account"
      description="We will email you a 6-digit code to confirm your account."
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
        <FormField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="e.g. name@example.com"
          hint="We will send a 6-digit code to confirm your email."
          registration={register('email')}
          error={errors.email?.message}
        />
        <FormField
          id="phone"
          label="Mobile number (optional)"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="e.g. 017XXXXXXXX"
          hint="Saved as a contact number. It is not verified yet and is not used to sign in."
          registration={register('phone')}
          error={errors.phone?.message}
        />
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
