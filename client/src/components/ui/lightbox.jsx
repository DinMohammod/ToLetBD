import { useEffect, useRef, useState } from 'react';
import { RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { msg } from '@/i18n';

const ZOOMS = [1, 1.5, 2, 3, 4];

/**
 * Fullscreen image viewer for reading small print on documents: zoom in steps (the image grows and
 * the view scrolls), rotate a sideways photo, Esc or the close button to leave.
 */
export function Lightbox({ src, alt, onClose }) {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(0);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (src && el && !el.open) el.showModal();
    if (!src && el?.open) el.close();
    setZoom(0);
    setTurn(0);
  }, [src]);

  const scale = ZOOMS[zoom];
  const sideways = turn % 2 === 1;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={alt}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/90 p-0 text-white backdrop:bg-black/70"
    >
      {src && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4">
            <p className="truncate text-sm font-medium">{alt}</p>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/15 hover:text-white"
                disabled={zoom === 0}
                onClick={() => setZoom((z) => Math.max(0, z - 1))}
                aria-label={msg('Zoom out')}
              >
                <ZoomOut aria-hidden />
              </Button>
              <span className="w-12 text-center text-xs tabular-nums">
                {Math.round(scale * 100)}%
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/15 hover:text-white"
                disabled={zoom === ZOOMS.length - 1}
                onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}
                aria-label={msg('Zoom in')}
              >
                <ZoomIn aria-hidden />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/15 hover:text-white"
                onClick={() => setTurn((t) => (t + 1) % 4)}
                aria-label={msg('Rotate')}
              >
                <RotateCw aria-hidden />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/15 hover:text-white"
                onClick={onClose}
                aria-label={msg('Close')}
              >
                <X aria-hidden />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-auto">
            <div
              className="flex min-h-full min-w-full items-center justify-center p-4"
              style={{ width: `${scale * 100}%`, height: zoom ? `${scale * 100}%` : undefined }}
            >
              <img
                src={src}
                alt={alt}
                onClick={() => setZoom((z) => (z === 0 ? 2 : 0))}
                className={
                  zoom
                    ? 'max-w-none cursor-zoom-out'
                    : 'max-h-[calc(100dvh-5rem)] max-w-full cursor-zoom-in object-contain'
                }
                style={{
                  width: zoom ? '100%' : undefined,
                  transform: turn ? `rotate(${turn * 90}deg)` : undefined,
                  ...(sideways && !zoom
                    ? { maxHeight: '90vw', maxWidth: 'calc(100dvh - 5rem)' }
                    : {}),
                }}
              />
            </div>
          </div>
          <p className="px-4 pb-2 text-center text-xs text-white/60">
            {msg('Click the image or use the buttons to zoom. Esc closes.')}
          </p>
        </div>
      )}
    </dialog>
  );
}
