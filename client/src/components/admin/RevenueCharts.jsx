import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { SERIES, taka } from '@/lib/revenue';
import { msg } from '@/i18n';

/**
 * Revenue charts, drawn in SVG. Series colours are the validated categorical slots 1-4, in a fixed
 * order that follows the income stream, never its rank (so filtering never repaints a stream).
 * Three of them are light on white, so every chart has a legend and a table view.
 */

const short = (n) =>
  n >= 10_000_000
    ? `৳${(n / 10_000_000).toFixed(1)}cr`
    : n >= 100_000
      ? `৳${(n / 100_000).toFixed(1)}L`
      : n >= 1000
        ? `৳${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`
        : `৳${n}`;

/** A round axis maximum and 4 even steps above the largest value. */
function niceMax(v) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * p * 4 >= v) * p;
  return step * 4;
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) =>
      setWidth(Math.max(240, Math.floor(e.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

export function Legend({ series }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {series.map((s) => (
        <li key={s.field} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/** Stacked bars over time, one stack per day/month/year, with a hover tooltip per stack. */
export function StackedTrendChart({ buckets, series, height = 280 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { top: 12, right: 8, bottom: 28, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(
    Math.max(0, ...buckets.map((b) => series.reduce((n, s) => n + b[s.field], 0))),
  );
  const slot = plotW / Math.max(1, buckets.length);
  const barW = Math.max(2, Math.min(40, slot * 0.62));
  const y = (v) => pad.top + plotH - (v / max) * plotH;
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  // Show at most ~8 x labels so they never collide.
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(plotW / 72))));
  const tip = hover !== null ? buckets[hover] : null;

  return (
    // min-w-0 + overflow-hidden: the chart takes the width it is given and never widens its card.
    <div ref={ref} className="relative w-full min-w-0 overflow-hidden">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={msg('Revenue over time, stacked by income stream')}
          onMouseLeave={() => setHover(null)}
          className="block"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--border)"
                strokeDasharray={t === 0 ? undefined : '2 4'}
              />
              <text
                x={pad.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {short(t)}
              </text>
            </g>
          ))}
          {buckets.map((b, i) => {
            const x = pad.left + slot * i + (slot - barW) / 2;
            let acc = 0;
            const parts = series.filter((s) => b[s.field] > 0);
            return (
              <g key={b.key} opacity={hover === null || hover === i ? 1 : 0.55}>
                {parts.map((s, j) => {
                  const top = y(acc + b[s.field]);
                  const bottom = y(acc);
                  acc += b[s.field];
                  const isTop = j === parts.length - 1;
                  // 2px surface gap between stacked segments; 4px rounded top on the stack.
                  const h = Math.max(0, bottom - top - (j > 0 ? 2 : 0));
                  const r = isTop ? Math.min(4, barW / 2, h) : 0;
                  return (
                    <path
                      key={s.field}
                      fill={s.color}
                      d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                    />
                  );
                })}
                {i % every === 0 && (
                  <text
                    x={x + barW / 2}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[11px]"
                  >
                    {b.label}
                  </text>
                )}
                {/* Hit target: the whole column, taller and wider than the bar. */}
                <rect
                  x={pad.left + slot * i}
                  y={pad.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {tip && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-56 rounded-xl border bg-popover p-3 text-xs shadow-lift"
          style={{
            left: Math.min(
              Math.max(0, pad.left + slot * hover + slot / 2 - 112),
              Math.max(0, width - 224),
            ),
          }}
        >
          <p className="mb-1.5 flex justify-between font-semibold">
            <span>{tip.label}</span>
            <span className="tabular-nums">
              {taka(series.reduce((n, s) => n + tip[s.field], 0))}
            </span>
          </p>
          <ul className="grid gap-1">
            {series.map((s) => (
              <li key={s.field} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </span>
                <span className="tabular-nums">{taka(tip[s.field])}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Each stream's share of the total: name, bar and figures per row, bars aligned. */
export function SourceShareList({ bySource, total }) {
  return (
    <ul className="grid gap-3">
      {SERIES.map((s) => {
        const value = bySource?.[s.source] ?? 0;
        const pct = total > 0 ? (value / total) * 100 : 0;
        return (
          <li key={s.source} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                {s.label}
              </span>
              <span className="tabular-nums">
                <strong>{taka(value)}</strong>{' '}
                <span className="text-muted-foreground">
                  {pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%
                </span>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn('h-full rounded-full transition-[width] duration-300')}
                style={{ width: `${pct}%`, background: s.color }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
