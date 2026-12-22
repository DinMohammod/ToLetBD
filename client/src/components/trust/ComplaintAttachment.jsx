import { useState } from 'react';
import { ImageOff, Paperclip } from 'lucide-react';
import { Skeleton } from '@/components/ui/feedback';
import { Lightbox } from '@/components/ui/lightbox';
import { useProtectedImage } from '@/lib/useProtectedImage';
import { msg } from '@/i18n';

/**
 * A complaint screenshot. It has no public address: it is fetched with the signed-in session from
 * an endpoint that checks who is asking (the reporter's own, or an admin's), then shown full screen
 * on click. With loadOnClick it is only fetched when asked for.
 */
export function ComplaintAttachment({ path, label = 'Evidence', loadOnClick = false }) {
  const [wanted, setWanted] = useState(!loadOnClick);
  const [zoomed, setZoomed] = useState(false);
  const { url, error, loading } = useProtectedImage(path, wanted);

  if (!wanted) {
    return (
      <button
        type="button"
        onClick={() => setWanted(true)}
        className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
      >
        <Paperclip className="size-3.5" aria-hidden /> {msg('View attachment')}
      </button>
    );
  }
  return (
    <div className="grid gap-1.5 text-sm">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Paperclip className="size-3.5" aria-hidden /> {label}
        {url && msg(' (click to open full size)')}
      </span>
      {loading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : error || !url ? (
        <p className="flex items-center gap-1.5 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
          <ImageOff className="size-4" aria-hidden />{' '}
          {msg('This attachment is no longer available.')}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setZoomed(true)}
          className="w-fit"
          aria-label={msg('Open {value} full size', { value: label.toLowerCase() })}
        >
          <img
            src={url}
            alt={msg('{label} attached by the reporter', { label })}
            className="max-h-72 w-full rounded-xl border bg-muted object-contain"
          />
        </button>
      )}
      <Lightbox src={zoomed ? url : null} alt={label} onClose={() => setZoomed(false)} />
    </div>
  );
}
