import { FlaskConical } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { msg } from '@/i18n';

/** On a test copy of the site (APP_ENV=staging) a strip at the top says payments are not real. */
export function DemoBanner() {
  const { data } = useQuery({
    queryKey: ['site'],
    queryFn: () => api('/site'),
    staleTime: Infinity,
    retry: false,
  });
  if (!data?.demo) return null;
  return (
    <div
      role="note"
      className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-950 sm:text-sm"
    >
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      <span>{msg('Demo site for testing. Payments are simulated: no real money is charged.')}</span>
    </div>
  );
}
