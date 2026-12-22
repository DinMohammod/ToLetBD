import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { phoneSchema } from '@pp/shared';
import { AuthCard } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

const schema = z.object({ phone: phoneSchema });

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async ({ phone }) => {
    try {
      await api('/auth/otp/request', {
        method: 'POST',
        body: { phone, purpose: 'reset_password' },
        auth: false,
      });
      navigate('/reset-password', { state: { phone } });
    } catch (err) {
      setError('root', { message: err.message });
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      description="If the number is registered, we will send a reset code by SMS."
      footer={
        <Link to="/login" className="text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
        <FormField
          id="phone"
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="017XXXXXXXX"
          registration={register('phone')}
          error={errors.phone?.message}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Sending...' : 'Send reset code'}
        </Button>
      </form>
    </AuthCard>
  );
}
