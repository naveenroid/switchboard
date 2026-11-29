"use client";

import { useState } from "react";
import { compact } from "@/lib/format";

type Props = {
  /** Checks per bucket, oldest first. */
  values: number[];
  /** Labels each bucket for the hover readout, e.g. (i) => "3 min ago". */
  bucketLabel: (index: number) => string;
  summary: string;
  caption: string;
};

const WIDTH = 150;
const HEIGHT = 32;
const GAP = 2;

/**
 * Single-series bar sparkline (checks per minute). Hovering a bar shows its
 * value in the caption; the SVG carries a text summary for screen readers.
 */
export function UsageBars({ values, bucketLabel, summary, caption }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const barWidth = (WIDTH - GAP * (values.length - 1)) / values.length;

  return (
    <div className="flex flex-col items-end gap-1">
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={summary}
        onMouseLeave={() => setHover(null)}
      >
        <line x1={0} x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} stroke="var(--color-baseline)" strokeWidth={1} />
        {values.map((v, i) => {
          const h = v === 0 ? 0 : Math.max(2, (v / max) * (HEIGHT - 2));
          const x = i * (barWidth + GAP);
          const isLast = i === values.length - 1;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              {/* Hit target is the full column, larger than the bar itself. */}
              <rect x={x - GAP / 2} y={0} width={barWidth + GAP} height={HEIGHT} fill="transparent" />
              {h > 0 && (
                <rect
                  x={x}
                  y={HEIGHT - 1 - h}
                  width={barWidth}
                  height={h}
                  rx={1.5}
                  fill={hover === i ? "var(--color-ink)" : isLast ? "var(--color-accent)" : "var(--color-series)"}
                />
              )}
            </g>
          );
        })}
      </svg>
      <span className="h-4 text-[12px] leading-4 tabular-nums text-muted">
        {hover === null ? caption : `${compact(values[hover])} checks · ${bucketLabel(hover)}`}
      </span>
    </div>
  );
}
