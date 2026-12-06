import { describe, expect, test } from "bun:test";
import { History, type EntryStore, type HistoryEntry } from "./history-store";
import { DEFAULT_SETTINGS } from "./settings";

function memoryStore(): EntryStore {
  const map = new Map<string, HistoryEntry>();
  return {
    put: async (e) => void map.set(e.id, e),
    all: async () => [...map.values()],
    remove: async (id) => void map.delete(id),
  };
}

const entry = (n: number): HistoryEntry => ({
  id: `e${n}`,
  createdAt: n,
  text: `take ${n}`,
  settings: DEFAULT_SETTINGS,
  metrics: { queueWaitMs: null, ttfaMs: 100, totalMs: 500, audioSec: 2 },
  chunks: [],
  sampleRate: 24000,
  pcm: new Blob([new Uint8Array(4)]),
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
});
