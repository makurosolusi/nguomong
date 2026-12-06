import { useId, useMemo, useState } from "react";
import { sparkline } from "../lib/sparkline.logic";

const W = 160;
const H = 44;

interface Props {
  values: readonly number[];
  /** Short text per value shown on hover or focus, e.g. "Dec 4: 12". */
  labels: readonly string[];
  /** Accessible summary of the whole trend. */
  ariaLabel: string;
}

/** Dependency-free SVG sparkline with a gradient fill; pointer or arrow keys scrub through the days. */
export function Sparkline({ values, labels, ariaLabel }: Props) {
  const gid = useId();
  const geo = useMemo(() => sparkline(values, W, H, 3), [values]);
  const [active, setActive] = useState<number | null>(null);
  const point = active === null ? null : geo.points[active];

  const scrub = (clientX: number, el: Element) => {
    const rect = el.getBoundingClientRect();
    const ratio = rect.width === 0 ? 0 : (clientX - rect.left) / rect.width;
    setActive(Math.min(values.length - 1, Math.max(0, Math.round(ratio * (values.length - 1)))));
  };

  return (
    <div className="relative">
      <div className="mb-1 h-4 truncate text-right text-[0.7rem] text-muted-foreground tabular-nums" aria-hidden="true">
        {active === null ? "" : labels[active]}
      </div>
      <div
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        className="relative rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        onPointerMove={(e) => scrub(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (dir) setActive((a) => Math.min(values.length - 1, Math.max(0, (a ?? values.length - 1) + dir)));
          if (e.key === "Escape") setActive(null);
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-11 w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.4" />
              <stop offset="100%" stopColor="var(--chart-2)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${gid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--primary)" />
              <stop offset="100%" stopColor="var(--chart-2)" />
            </linearGradient>
          </defs>
          <path d={geo.area} fill={`url(#${gid}-fill)`} />
          <path d={geo.line} fill="none" stroke={`url(#${gid}-stroke)`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {point && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-chart-2"
            style={{ left: `${(point.x / W) * 100}%`, top: `${(point.y / H) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}
