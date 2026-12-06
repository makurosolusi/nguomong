import clsx from "clsx";
import { useEffect, useRef } from "react";
import { orbBackground } from "../features/playground/lib/voices";
import { usePrefersReducedMotion } from "../lib/use-reduced-motion";

interface OrbProps {
  hues: [number, number];
  /** Pixel size. */
  size: number;
  /** When set, the orb pulses with this 0..1 loudness reading while `active`. */
  level?: () => number;
  active?: boolean;
  /** Gentle idle float (off for dense lists). */
  floating?: boolean;
  className?: string;
}

/** A glossy gradient sphere that stands in for a voice. */
export function Orb({ hues, size, level, active = false, floating = false, className }: OrbProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !active || !level || reduced) return;
    let raf = 0;
    const tick = () => {
      el.style.setProperty("--lvl", level().toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--lvl", "0");
    };
  }, [active, level, reduced]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={clsx("relative inline-block shrink-0 rounded-full", floating && "float", className)}
      style={{
        width: size,
        height: size,
        background: orbBackground(hues),
        boxShadow: `0 ${size / 6}px ${size / 2}px -${size / 6}px hsl(${hues[0]} 90% 60% / .55), inset 0 -${size / 10}px ${size / 5}px hsl(${hues[1]} 90% 30% / .35)`,
        transform: "scale(calc(1 + var(--lvl, 0) * 0.24))",
        transition: "transform 80ms linear",
      }}
    />
  );
}
