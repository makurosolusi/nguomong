import type { AppDb } from "../db";
import type { Logger } from "../logger";
import { upsertUsage, utcDay, type RecordUsageInput, type UsageRow } from "./usage.repository";

export const USAGE_FLUSH_INTERVAL_MS = 5_000;

const keyOf = (r: { day: string; subject: string }) => `${r.day}\0${r.subject}`;

/** Merges per-request usage in memory and writes it in one transaction per interval (never per chunk). */
export class UsageBuffer {
  private rows = new Map<string, UsageRow>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly db: AppDb, private readonly logger?: Logger) {}

  /** Adds one finished request. `day` defaults to today (UTC). */
  record(e: Omit<RecordUsageInput, "day"> & { day?: string }): void {
    const day = e.day ?? utcDay();
    this.merge({ day, subject: e.subject, userId: e.userId, requests: 1, chars: e.chars, audioMs: e.audioMs, errors: e.error ? 1 : 0 });
  }

  /** Writes what is buffered. On failure the rows stay for the next flush and the error is rethrown with context. */
  flush(): void {
    if (this.rows.size === 0) return;
    const batch = [...this.rows.values()];
    this.rows.clear();
    try {
      upsertUsage(this.db, batch);
    } catch (err) {
      for (const r of batch) this.merge(r);
      throw new Error(`usage flush failed (${batch.length} rows kept for retry): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
  }

  /** Flushes every interval until `stop()`. Timer failures are logged, not thrown. */
  start(intervalMs = USAGE_FLUSH_INTERVAL_MS): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      try {
        this.flush();
      } catch (err) {
        this.logger?.error("usage flush failed", { error: err instanceof Error ? err.message : String(err) });
      }
    }, intervalMs);
    this.timer.unref?.();
  }

  /** Stops the timer and flushes the remainder (call at shutdown, before the DB closes). */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.flush();
  }

  private merge(r: UsageRow): void {
    const cur = this.rows.get(keyOf(r));
    if (!cur) return void this.rows.set(keyOf(r), { ...r });
    cur.requests += r.requests;
    cur.chars += r.chars;
    cur.audioMs += r.audioMs;
    cur.errors += r.errors;
  }
}
