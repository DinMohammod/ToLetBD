import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { forgotPasswordSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';
import { msg } from '@/i18n';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async ({ email }) => {
    try {
      const data = await api('/auth/password/forgot', {
        method: 'POST',
        body: { email },
        auth: false,
      });
      navigate('/reset-password', { state: { email, verification: data.verification || {} } });
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <AuthCard
      title={msg('Reset your password')}
      description={msg(
        "Enter your account's email address. If it is registered, we will email you a reset code.",
      )}
      footer={
        <Link to="/login" className="text-primary hover:underline">
          {msg('Back to sign in')}
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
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
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? msg('Sending...') : msg('Send reset code')}
        </Button>
      </form>
    </AuthCard>
  );
}
