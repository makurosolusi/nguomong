const WEEK_DAYS = 7;

/** Today's change against the 7-day daily average as a fraction (0.25 = +25%); null when there is no baseline. */
export function trendDelta(today: number, last7d: number): number | null {
  const avg = last7d / WEEK_DAYS;
  return avg > 0 ? (today - avg) / avg : null;
}

/** Widths (0-100) of today's bar and the daily-average bar, both scaled to the larger of the two. */
export function trendBars(today: number, last7d: number): { today: number; average: number } {
  const avg = last7d / WEEK_DAYS;
  const max = Math.max(today, avg);
  return max > 0 ? { today: (today / max) * 100, average: (avg / max) * 100 } : { today: 0, average: 0 };
}

/** Part of `whole` as a fraction; 0 for an empty whole. */
export const share = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);

/** Audio length as "2h 5m", "4m 12s" or "38s" in the given locale. */
export function formatAudio(ms: number, locale: string): string {
  const unit = (n: number, u: string) => new Intl.NumberFormat(locale, { style: "unit", unit: u, unitDisplay: "narrow", maximumFractionDigits: 0 }).format(n);
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${unit(h, "hour")} ${unit(m, "minute")}` : unit(h, "hour");
  if (m > 0) return `${unit(m, "minute")} ${unit(s % 60, "second")}`;
  return unit(s, "second");
}

/** 12400 -> "12K" in the given locale; small numbers stay exact. */
export const compact = (n: number, locale: string): string => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
