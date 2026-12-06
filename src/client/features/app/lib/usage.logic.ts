import { z } from "zod";

const DAY_MS = 86_400_000;

/** One `GET /api/me/usage` row: a subject's counters for one UTC day. */
export const UsageRowSchema = z.object({
  day: z.string(),
  subject: z.string(),
  userId: z.string().nullable().optional(),
  requests: z.number(),
  chars: z.number(),
  audioMs: z.number(),
  errors: z.number(),
});
export type UsageRow = z.infer<typeof UsageRowSchema>;

export const UsagePageSchema = z.object({ items: z.array(UsageRowSchema), total: z.number(), limit: z.number(), offset: z.number() });
export type UsagePage = z.infer<typeof UsagePageSchema>;

export interface Totals {
  requests: number;
  chars: number;
  audioMs: number;
  errors: number;
}

export const ZERO_TOTALS: Totals = { requests: 0, chars: 0, audioMs: 0, errors: 0 };

/** UTC `YYYY-MM-DD`, the server's day key. */
export const utcDay = (d: Date): string => d.toISOString().slice(0, 10);

export function sumTotals(rows: readonly Totals[]): Totals {
  return rows.reduce<Totals>(
    (t, r) => ({ requests: t.requests + r.requests, chars: t.chars + r.chars, audioMs: t.audioMs + r.audioMs, errors: t.errors + r.errors }),
    { ...ZERO_TOTALS },
  );
}

/** The last `days` UTC days ending at `now`, oldest first. */
export function lastDays(now: Date, days: number): string[] {
  return Array.from({ length: days }, (_, i) => utcDay(new Date(now.getTime() - (days - 1 - i) * DAY_MS)));
}

export interface DailyPoint extends Totals {
  day: string;
}

/** One point per day of the window, zero-filled, so a sparkline never skips a quiet day. */
export function dailySeries(rows: readonly UsageRow[], now: Date, days: number): DailyPoint[] {
  return lastDays(now, days).map((day) => ({ day, ...sumTotals(rows.filter((r) => r.day === day)) }));
}

export interface Kpis {
  today: Totals;
  week: Totals;
  series: DailyPoint[];
}

export const KPI_DAYS = 7;

/** KPI tiles for the dashboard: today, the trailing 7 days, and the per-day series behind the sparklines. */
export function aggregateKpis(rows: readonly UsageRow[], now: Date): Kpis {
  const series = dailySeries(rows, now, KPI_DAYS);
  return { today: sumTotals(series.slice(-1)), week: sumTotals(series), series };
}

export const MS_PER_MINUTE = 60_000;
export const msToMinutes = (ms: number): number => ms / MS_PER_MINUTE;

const KEY_PREFIX = "key:";
const SESSION_PREFIX = "session:";

export type SubjectKind = "key" | "session" | "other";

/** What a usage `subject` is: `key:<id>`, the playground session, or something else (config key). */
export function parseSubject(subject: string): { kind: SubjectKind; keyId: string | null } {
  if (subject.startsWith(KEY_PREFIX)) return { kind: "key", keyId: subject.slice(KEY_PREFIX.length) };
  if (subject.startsWith(SESSION_PREFIX)) return { kind: "session", keyId: null };
  return { kind: "other", keyId: null };
}

/** True when any row came from the signed-in playground, which is how "tried the playground" is detected. */
export const hasPlaygroundUse = (rows: readonly UsageRow[]): boolean => rows.some((r) => parseSubject(r.subject).kind === "session" && r.requests > 0);
