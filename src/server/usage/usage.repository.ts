import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { AppDb } from "../db";
import { apiUsageDaily } from "../db/schema";

/** Largest page a list query returns (design §3: list endpoints take limit ≤ 100). */
export const MAX_PAGE_LIMIT = 100;
export const DEFAULT_PAGE_LIMIT = 50;

/** One request's worth of usage (or several, once the buffer has merged them). */
export interface UsageRow {
  /** UTC day, `YYYY-MM-DD`. */
  day: string;
  /** `key:<id>`, `session:<uid>` or `config:<n>`. */
  subject: string;
  userId: string | null;
  requests: number;
  chars: number;
  audioMs: number;
  errors: number;
}

export interface RecordUsageInput { day: string; subject: string; userId: string | null; chars: number; audioMs: number; error: boolean }
export interface DayRange { from: string; to: string }
export interface Page { limit?: number; offset?: number }

export const utcDay = (d = new Date()): string => d.toISOString().slice(0, 10);

/** Adds rows to `api_usage_daily`, accumulating onto an existing (day, subject) row. */
export function upsertUsage(db: AppDb, rows: UsageRow[]): void {
  if (rows.length === 0) return;
  db.transaction((tx) => {
    for (const r of rows) {
      tx.insert(apiUsageDaily).values(r).onConflictDoUpdate({
        target: [apiUsageDaily.day, apiUsageDaily.subject],
        set: {
          requests: sql`${apiUsageDaily.requests} + ${r.requests}`,
          chars: sql`${apiUsageDaily.chars} + ${r.chars}`,
          audioMs: sql`${apiUsageDaily.audioMs} + ${r.audioMs}`,
          errors: sql`${apiUsageDaily.errors} + ${r.errors}`,
        },
      }).run();
    }
  });
}

/** Writes one request straight to the database (the server batches through `UsageBuffer` instead). */
export function recordUsage(db: AppDb, e: RecordUsageInput): void {
  upsertUsage(db, [{ day: e.day, subject: e.subject, userId: e.userId, requests: 1, chars: e.chars, audioMs: e.audioMs, errors: e.error ? 1 : 0 }]);
}

const clampPage = (p: Page) => ({
  limit: Math.min(Math.max(Math.trunc(Number.isFinite(p.limit) ? (p.limit as number) : DEFAULT_PAGE_LIMIT), 1), MAX_PAGE_LIMIT),
  offset: Math.max(Math.trunc(Number.isFinite(p.offset) ? (p.offset as number) : 0), 0),
});

/** Daily rows for one user, newest day first (uses `api_usage_user_day_idx`). Offset paging: a user has few rows per day. */
export function usageForUser(db: AppDb, userId: string, range: DayRange, page: Page = {}) {
  const { limit, offset } = clampPage(page);
  return db.select().from(apiUsageDaily)
    .where(and(eq(apiUsageDaily.userId, userId), gte(apiUsageDaily.day, range.from), lte(apiUsageDaily.day, range.to)))
    .orderBy(desc(apiUsageDaily.day), asc(apiUsageDaily.subject))
    .limit(limit).offset(offset).all();
}

/** Per-user totals over the range, heaviest first; `userId` null groups config keys and deleted users. */
export function usageSummary(db: AppDb, range: DayRange, page: Page = {}) {
  const { limit, offset } = clampPage(page);
  const chars = sql<number>`sum(${apiUsageDaily.chars})`;
  return db.select({
    userId: apiUsageDaily.userId,
    requests: sql<number>`sum(${apiUsageDaily.requests})`,
    chars,
    audioMs: sql<number>`sum(${apiUsageDaily.audioMs})`,
    errors: sql<number>`sum(${apiUsageDaily.errors})`,
  }).from(apiUsageDaily)
    .where(and(gte(apiUsageDaily.day, range.from), lte(apiUsageDaily.day, range.to)))
    .groupBy(apiUsageDaily.userId)
    .orderBy(desc(chars), asc(apiUsageDaily.userId))
    .limit(limit).offset(offset).all();
}
