import { ImageOff } from 'lucide-react';
import { Skeleton } from '@/components/ui/feedback';
import { useProtectedImage } from '@/lib/useProtectedImage';
import { msg } from '@/i18n';

/** The house nameplate photo. It has no public URL: it loads with the sign-in token. */
export function NameplatePhoto({ listingId, version, className = '' }) {
  const { url, error, loading } = useProtectedImage(
    `/listings/${listingId}/nameplate${version ? `?v=${version}` : ''}`,
  );
  if (loading) return <Skeleton className={`aspect-[4/3] w-full rounded-xl ${className}`} />;
  if (error || !url)
    return (
      <p className={`flex items-center gap-2 text-sm text-muted-foreground ${className}`}>
        <ImageOff className="size-4" aria-hidden /> {msg('Could not load the nameplate photo.')}
      </p>
    );
  return (
    <img
      src={url}
      alt={msg('House nameplate')}
      className={`w-full rounded-xl border object-contain ${className}`}
    />
  );
}
