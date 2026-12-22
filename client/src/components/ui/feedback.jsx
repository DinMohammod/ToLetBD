import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A small spinning indicator. Pair it with visible text or an aria-label. */
export function Spinner({ className, ...props }) {
  return <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden {...props} />;
}

/** Centered spinner with a short message, for sections that are still loading. */
export function LoadingState({ label = 'Loading...', className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground',
        className,
      )}
    >
      <Spinner className="text-primary" />
      <span>{label}</span>
    </div>
  );
}

/** A soft grey placeholder block that pulses while content loads. */
export function Skeleton({ className, ...props }) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-lg bg-muted', className)} {...props} />
  );
}

/** Friendly empty state: icon, title, a line of help and an optional action. */
export function EmptyState({ icon: Icon, title, children, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center',
        className,
      )}
    >
      {Icon && (
        <span className="mb-1 flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Page title block used at the top of app pages. */
export function PageHeader({ title, description, actions, className }) {
  return (
    <div
      className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}
    >
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
