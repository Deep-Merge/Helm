import { useState } from "react";
import { cn } from "@/lib/utils";

export interface Bar {
  key: string;
  value: number;
  /** Axis label under the bar; empty to skip (keeps the axis sparse). */
  label: string;
  /** First tooltip line, e.g. "Mon, Dec 8". */
  title: string;
  /** Second tooltip line, e.g. "16 bids". */
  detail: string;
}

/** Round the top of the scale up to 1, 2, 2.5 or 5 × 10ⁿ so gridlines land on whole numbers. */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = max / 4;
  const pow = 10 ** Math.floor(Math.log10(step));
  const nice = [1, 2, 2.5, 5, 10].find((m) => m * pow >= step)! * pow;
  return nice * 4;
}

/** Single-series vertical bar chart: recessive grid, 4px rounded tops, 2px gaps, hover tooltip. */
export function BarChart({ bars, height = 180, ariaLabel }: { bars: Bar[]; height?: number; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(top * t));
  const h = hover === null ? null : bars[hover];

  return (
    <figure aria-label={ariaLabel} className="flex gap-3 select-none">
      {/* Y axis */}
      <div className="relative w-8 shrink-0 text-right text-[11px] text-fg-muted tabular-nums" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 leading-none" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>
            {t}
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
          {/* Gridlines */}
          {ticks.map((t) => (
            <div
              key={t}
              className={cn("absolute inset-x-0 border-t", t === 0 ? "border-border" : "border-border/40 border-dashed")}
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}

          {/* Bars: each column is a full-height hit target */}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {bars.map((b, i) => (
              <div
                key={b.key}
                className="flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => setHover(i)}
                role="img"
                aria-label={`${b.title}: ${b.detail}`}
              >
                <div
                  className={cn(
                    "w-full rounded-t-[4px] transition-colors duration-(--duration-fast)",
                    hover === i ? "bg-accent" : hover === null ? "bg-accent/80" : "bg-accent/45",
                  )}
                  style={{ height: b.value > 0 ? `max(2px, ${(b.value / top) * 100}%)` : 0 }}
                />
              </div>
            ))}
          </div>

          {/* Tooltip */}
          {h && hover !== null && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md border border-border bg-elevated px-2.5 py-1.5 text-[12px] whitespace-nowrap shadow-lg"
              style={{
                left: `clamp(48px, ${((hover + 0.5) / bars.length) * 100}%, calc(100% - 48px))`,
                bottom: `calc(${(h.value / top) * 100}% + 8px)`,
              }}
            >
              <div className="text-fg-muted">{h.title}</div>
              <div className="font-medium text-fg tabular-nums">{h.detail}</div>
            </div>
          )}
        </div>

        {/* X axis */}
        <div className="mt-2 flex gap-[2px] text-[11px] text-fg-muted tabular-nums">
          {bars.map((b) => (
            <div key={b.key} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
              {b.label}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
