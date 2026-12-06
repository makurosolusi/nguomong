import type { LogFields, LogLevel } from ".";

/** Log lines kept in memory for /dev/logs; the oldest are dropped first. */
export const LOG_RING_CAPACITY = 2000;
export const LOG_MAX_LIMIT = 100;
const LOG_DEFAULT_LIMIT = 50;

export interface LogRecord {
  /** Monotonic, never reused: the paging cursor. */
  id: number;
  time: string;
  level: Exclude<LogLevel, "silent">;
  msg: string;
  /** Already redacted by the logger. */
  fields: LogFields;
}

export interface LogQuery {
  /** Return records older than this id. */
  cursor?: number;
  limit?: number;
  level?: LogRecord["level"];
  /** Case-insensitive substring of the message or the fields. */
  q?: string;
}

/** Fixed-size in-memory buffer of the most recent (redacted) log records. */
export class LogRing {
  private readonly records: LogRecord[] = [];
  private nextId = 1;

  constructor(private readonly capacity = LOG_RING_CAPACITY) {}

  push(level: LogRecord["level"], msg: string, fields: LogFields): void {
    this.records.push({ id: this.nextId++, time: new Date().toISOString(), level, msg, fields });
    if (this.records.length > this.capacity) this.records.shift();
  }

  /** Newest-first page; pass `nextCursor` back as `cursor` for the next one. */
  list(q: LogQuery = {}): { items: LogRecord[]; nextCursor: number | null } {
    const limit = Math.min(Math.max(Math.trunc(q.limit ?? LOG_DEFAULT_LIMIT) || LOG_DEFAULT_LIMIT, 1), LOG_MAX_LIMIT);
    const needle = q.q?.toLowerCase();
    const items: LogRecord[] = [];
    let more = false;
    for (let i = this.records.length - 1; i >= 0; i--) {
      const r = this.records[i] as LogRecord;
      if (q.cursor !== undefined && r.id >= q.cursor) continue;
      if (q.level && r.level !== q.level) continue;
      if (needle && !`${r.msg} ${JSON.stringify(r.fields)}`.toLowerCase().includes(needle)) continue;
      if (items.length === limit) {
        more = true;
        break;
      }
      items.push(r);
    }
    return { items, nextCursor: more ? (items.at(-1)?.id ?? null) : null };
  }
}
