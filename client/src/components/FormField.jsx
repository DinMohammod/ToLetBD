import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { msg, translateText } from '@/i18n';

/** Label + input + error message, wired to react-hook-form's register(). */
export function FormField({
  id,
  label,
  error,
  hint,
  registration,
  type,
  className,
  ...inputProps
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const input = (
    <Input
      id={id}
      type={isPassword ? (showPassword ? 'text' : 'password') : type}
      aria-invalid={Boolean(error)}
      aria-describedby={describedBy}
      className={isPassword ? cn('pr-10', className) : className}
      {...registration}
      {...inputProps}
    />
  );

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {isPassword ? (
        <div className="relative">
          {input}
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? msg('Hide password') : msg('Show password')}
            aria-pressed={showPassword}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
          </button>
        </div>
      ) : (
        input
      )}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {translateText(error)}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
