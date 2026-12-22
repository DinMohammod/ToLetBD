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
import { useI18n, msg } from '@/i18n';

const ACCOUNT_TYPES = [
  {
    value: 'user',
    title: 'auth.lookingTitle',
    text: 'auth.lookingText',
  },
  {
    value: 'owner',
    title: 'auth.listingTitle',
    text: 'auth.listingText',
  },
];

export default function RegisterPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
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
      title={t('auth.registerTitle')}
      description={t('auth.registerText')}
      footer={
        <>
          {t('auth.alreadyRegistered')}{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            {t('common.signIn')}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{t('auth.accountType')}</legend>
          {ACCOUNT_TYPES.map((type) => (
            <label
              key={type.value}
              className={cn(
                'flex cursor-pointer gap-3 rounded-lg border p-3 text-sm',
                accountType === type.value && 'border-primary bg-accent',
              )}
            >
              <input
                type="radio"
                value={type.value}
                {...register('accountType')}
                className="mt-1 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-medium">{t(type.title)}</span>
                <span className="text-muted-foreground">{t(type.text)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <FormField
          id="name"
          label={t('auth.fullName')}
          autoComplete="name"
          placeholder={msg('e.g. Rahim Ahmed')}
          registration={register('name')}
          error={errors.name?.message}
        />
        <FormField
          id="email"
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          placeholder={msg('e.g. name@example.com')}
          hint={t('auth.emailHint')}
          registration={register('email')}
          error={errors.email?.message}
        />
        <FormField
          id="phone"
          label={t('auth.mobileOptional')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={msg('e.g. 017XXXXXXXX')}
          hint={t('auth.mobileHint')}
          registration={register('phone')}
          error={errors.phone?.message}
        />
        <FormField
          id="password"
          label={t('auth.password')}
          type="password"
          autoComplete="new-password"
          placeholder={msg('e.g. ToLet@2026')}
          hint={t('auth.passwordHint')}
          registration={register('password')}
          error={errors.password?.message}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('auth.creating') : t('auth.createAccount')}
        </Button>
      </form>
    </AuthCard>
  );
}
