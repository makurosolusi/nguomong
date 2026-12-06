const UNITS: readonly { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: "year", ms: 31_536_000_000 },
  { unit: "month", ms: 2_592_000_000 },
  { unit: "day", ms: 86_400_000 },
  { unit: "hour", ms: 3_600_000 },
  { unit: "minute", ms: 60_000 },
];

/** Largest whole unit of `target - now` for `Intl.RelativeTimeFormat` (negative = past); under a minute is "now". */
export function relativeParts(target: number, now: number): { value: number; unit: Intl.RelativeTimeFormatUnit } {
  const diff = target - now;
  const abs = Math.abs(diff);
  for (const { unit, ms } of UNITS) {
    if (abs >= ms) return { value: Math.trunc(diff / ms), unit };
  }
  return { value: 0, unit: "second" };
}

/** Rate-limit window in the largest clean unit: 60000 ms -> minutes 1. */
export function windowParts(ms: number): { unit: "seconds" | "minutes" | "hours"; count: number } {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s % 3600 === 0) return { unit: "hours", count: s / 3600 };
  if (s % 60 === 0) return { unit: "minutes", count: s / 60 };
  return { unit: "seconds", count: s };
}
