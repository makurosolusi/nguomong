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
  chunks: { text: string; startSec: number; start?: number; end?: number }[];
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

export class History {
  constructor(
    private readonly store: EntryStore,
    private readonly limit = HISTORY_LIMIT,
  ) {}

  /** Newest first. */
  async list(): Promise<HistoryEntry[]> {
    return (await this.store.all()).sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Saves an entry and drops the oldest ones beyond the limit; returns the new list. */
  async add(entry: HistoryEntry): Promise<HistoryEntry[]> {
    await this.store.put(entry);
    const all = await this.list();
    const stale = all.slice(this.limit);
    await Promise.all(stale.map((e) => this.store.remove(e.id)));
    return all.slice(0, this.limit);
  }

  async remove(id: string): Promise<HistoryEntry[]> {
    await this.store.remove(id);
    return this.list();
  }
}
