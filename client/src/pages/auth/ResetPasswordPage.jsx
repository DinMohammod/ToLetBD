import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { maskPhone, resetPasswordSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api, applyFieldErrors } from '@/lib/api';

export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const phone = location.state?.phone;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    values: { phone, code: '', newPassword: '' },
  });

  if (!phone) return <Navigate to="/forgot-password" replace />;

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
      description={`Enter the code sent to ${maskPhone(phone)}.`}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="code"
          label="Reset code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          registration={register('code')}
          error={errors.code?.message}
        />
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
      </form>
    </AuthCard>
  );
}
