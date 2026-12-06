import { describe, expect, test } from "bun:test";
import { History, isQuotaError, type EntryStore, type HistoryEntry } from "./history-store";
import { DEFAULT_SETTINGS } from "./settings";

function memoryStore(): EntryStore {
  const map = new Map<string, HistoryEntry>();
  return {
    put: async (e) => void map.set(e.id, e),
    all: async () => [...map.values()],
    remove: async (id) => void map.delete(id),
  };
}

const entry = (n: number, size = 4): HistoryEntry => ({
  id: `e${n}`,
  createdAt: n,
  text: `take ${n}`,
  settings: DEFAULT_SETTINGS,
  metrics: { queueWaitMs: null, ttfaMs: 100, totalMs: 500, audioSec: 2 },
  chunks: [],
  sampleRate: 24000,
  pcm: new Blob([new Uint8Array(size)]),
});

describe("History", () => {
  test("lists newest first", async () => {
    const h = new History(memoryStore());
    await h.add(entry(1));
    await h.add(entry(3));
    await h.add(entry(2));
    expect((await h.list()).map((e) => e.id)).toEqual(["e3", "e2", "e1"]);
  });

  test("keeps only the newest `limit` entries and deletes the rest from the store", async () => {
    const store = memoryStore();
    const h = new History(store, 3);
    for (let i = 1; i <= 5; i++) await h.add(entry(i));
    expect((await store.all()).map((e) => e.id).sort()).toEqual(["e3", "e4", "e5"]);
  });

  test("remove drops one entry", async () => {
    const h = new History(memoryStore());
    await h.add(entry(1));
    await h.add(entry(2));
    expect((await h.remove("e1")).map((e) => e.id)).toEqual(["e2"]);
  });

  test("evicts oldest entries beyond the byte budget but always keeps the newest", async () => {
    const store = memoryStore();
    const h = new History(store, 20, 100);
    for (let i = 1; i <= 3; i++) await h.add(entry(i, 40));
    expect((await store.all()).map((e) => e.id).sort()).toEqual(["e2", "e3"]);
    await h.add(entry(4, 500)); // alone over budget: still kept, everything older goes
    expect((await store.all()).map((e) => e.id)).toEqual(["e4"]);
  });

  test("propagates a quota error from the store so the UI can react", async () => {
    const quota = new DOMException("full", "QuotaExceededError");
    const h = new History({ ...memoryStore(), put: async () => Promise.reject(new Error("IndexedDB put failed", { cause: quota })) });
    const err = await h.add(entry(1)).catch((e: unknown) => e);
    expect(isQuotaError(err)).toBe(true);
    expect(isQuotaError(new Error("other"))).toBe(false);
  });

  test("clear empties the store", async () => {
    const store = memoryStore();
    const h = new History(store);
    await h.add(entry(1));
    await h.clear();
    expect(await store.all()).toEqual([]);
  });
});
