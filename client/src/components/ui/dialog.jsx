import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { msg } from '@/i18n';

/**
 * A modal built on the native <dialog> element: the browser keeps focus inside it, closes it on
 * Esc and hides the page behind it from screen readers.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  side = 'center',
}) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="dialog-title"
      aria-describedby={description ? 'dialog-description' : undefined}
      className={cn(
        'border bg-card p-0 text-foreground shadow-lift backdrop:bg-black/45 backdrop:backdrop-blur-[2px]',
        side === 'right'
          ? // Slide-over panel: full height on the right, full width on phones.
            'my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-xl overflow-y-auto rounded-none border-y-0 border-r-0 animate-in slide-in-from-right-8 fade-in duration-200'
          : 'm-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl',
        className,
      )}
    >
      {open && (
        <div className="grid gap-4 p-5 sm:p-6">
          <div
            className={cn(
              'flex items-start justify-between gap-3',
              side === 'right' &&
                'sticky -top-5 z-10 -mx-5 -mt-5 border-b bg-card px-5 pt-5 pb-4 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6',
            )}
          >
            <div className="grid gap-1">
              <h2 id="dialog-title" className="text-lg leading-tight font-semibold">
                {title}
              </h2>
              {description && (
                <p id="dialog-description" className="text-sm text-muted-foreground">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-m-1 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              aria-label={msg('Close')}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
