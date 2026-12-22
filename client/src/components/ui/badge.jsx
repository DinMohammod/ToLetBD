import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * The master prompt asks for clear indicators: Free, Locked, Verified, Available, Visit Request.
 * These variants are the single source for those colours across the app.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'text-foreground',
        free: 'border-success/30 bg-success/10 text-success',
        locked: 'border-warning/40 bg-warning/10 text-[oklch(0.5_0.12_60)]',
        verified: 'border-info/30 bg-info/10 text-info',
        available: 'border-success/30 bg-success text-white',
        visit: 'border-primary/30 bg-primary/10 text-primary',
        danger: 'border-destructive/30 bg-destructive/10 text-destructive',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

function Badge({ className, variant, ...props }) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
