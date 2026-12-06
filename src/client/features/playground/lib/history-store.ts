import type { Settings } from "./settings";

export interface HistoryMetrics {
  queueWaitMs: number | null;
  ttfaMs: number;
  totalMs: number;
  audioSec: number;
}

export interface HistoryEntry {
  id: string;
  createdAt: number;
  text: string;
  settings: Settings;
  metrics: HistoryMetrics;
  chunks: { text: string; startSec: number }[];
  sampleRate: number;
  /** Mono s16le PCM at `sampleRate`. */
  pcm: Blob;
}

/** Persistence backend; IndexedDB in the browser, a Map in tests. */
export interface EntryStore {
  put(entry: HistoryEntry): Promise<void>;
  all(): Promise<HistoryEntry[]>;
  remove(id: string): Promise<void>;
}

export const HISTORY_LIMIT = 20;
/** Total PCM bytes kept across entries; raw 24 kHz s16 audio is ~2.9 MB/min, so 20 long takes would exceed browser quotas. */
export const HISTORY_BYTE_BUDGET = 100 * 1024 * 1024;

/** True when a storage failure is the browser's quota error (IndexedDB wraps it as `cause`). */
export function isQuotaError(err: unknown): boolean {
  const named = (e: unknown) => (e as { name?: string } | null)?.name === "QuotaExceededError";
  return named(err) || named((err as { cause?: unknown } | null)?.cause);
}

export class History {
  constructor(
    private readonly store: EntryStore,
    private readonly limit = HISTORY_LIMIT,
    private readonly byteBudget = HISTORY_BYTE_BUDGET,
  ) {}

  /** Newest first. */
  async list(): Promise<HistoryEntry[]> {
    return (await this.store.all()).sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Saves an entry and drops the oldest ones beyond the count limit or byte budget (the newest is always kept); returns the new list. */
  async add(entry: HistoryEntry): Promise<HistoryEntry[]> {
    await this.store.put(entry);
    const all = await this.list();
    let bytes = 0;
    let n = 0;
    while (n < all.length && n < this.limit && (n === 0 || bytes + all[n]!.pcm.size <= this.byteBudget)) bytes += all[n++]!.pcm.size;
    const keep = all.slice(0, n);
    await Promise.all(all.slice(n).map((e) => this.store.remove(e.id)));
    return keep;
  }

  async clear(): Promise<void> {
    await Promise.all((await this.store.all()).map((e) => this.store.remove(e.id)));
  }

  async remove(id: string): Promise<HistoryEntry[]> {
    await this.store.remove(id);
    return this.list();
  }
}
