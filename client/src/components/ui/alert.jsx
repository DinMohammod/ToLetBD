import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const alertVariants = cva('relative w-full rounded-xl border px-4 py-3 text-sm leading-relaxed', {
  variants: {
    variant: {
      default: 'bg-card text-card-foreground',
      destructive: 'border-destructive/30 bg-destructive/5 text-destructive',
      success: 'border-success/30 bg-success/5 text-success',
      info: 'border-info/25 bg-info/5 text-info',
      warning: 'border-warning/40 bg-warning/10 text-[oklch(0.45_0.11_60)]',
    },
  },
  defaultVariants: { variant: 'default' },
});

function Alert({ className, variant, ...props }) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export { Alert };
