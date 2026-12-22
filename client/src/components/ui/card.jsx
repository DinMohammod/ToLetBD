import { cn } from '@/lib/utils';

const Card = ({ className, ...props }) => (
  <div
    data-slot="card"
    className={cn(
      'flex flex-col gap-5 rounded-2xl border bg-card py-5 sm:gap-6 sm:py-6 text-card-foreground shadow-soft',
      className,
    )}
    {...props}
  />
);
const CardHeader = ({ className, ...props }) => (
  <div data-slot="card-header" className={cn('grid gap-1.5 px-4 sm:px-6', className)} {...props} />
);
const CardTitle = ({ className, ...props }) => (
  <h2
    data-slot="card-title"
    className={cn('text-lg leading-snug font-semibold tracking-tight sm:text-xl', className)}
    {...props}
  />
);
const CardDescription = ({ className, ...props }) => (
  <p
    data-slot="card-description"
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
);
const CardContent = ({ className, ...props }) => (
  <div data-slot="card-content" className={cn('px-4 sm:px-6', className)} {...props} />
);
const CardFooter = ({ className, ...props }) => (
  <div
    data-slot="card-footer"
    className={cn('flex items-center px-4 sm:px-6', className)}
    {...props}
  />
);

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
