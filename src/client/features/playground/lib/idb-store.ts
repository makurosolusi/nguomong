import type { EntryStore, HistoryEntry } from "./history-store";

const DB_NAME = "nguomong";
const STORE = "history";

function request<T>(req: IDBRequest<T>, op: string): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error(`IndexedDB ${op} failed: ${req.error?.message ?? "unknown"}`, { cause: req.error }));
  });
}

function open(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
  return request(req, "open");
}

/** EntryStore backed by the browser's IndexedDB. */
export function createIdbStore(): EntryStore {
  const db = open();
  const tx = async (mode: IDBTransactionMode) => (await db).transaction(STORE, mode).objectStore(STORE);
  return {
    async put(entry: HistoryEntry) {
      await request((await tx("readwrite")).put(entry), "put");
    },
    async all() {
      return request((await tx("readonly")).getAll() as IDBRequest<HistoryEntry[]>, "getAll");
    },
    async remove(id: string) {
      await request((await tx("readwrite")).delete(id), "delete");
    },
  };
}
