import { useCallback, useEffect, useMemo, useState } from "react";
import { History, type HistoryEntry } from "../lib/history-store";
import { createIdbStore } from "../lib/idb-store";

/** Last-20 generations persisted in IndexedDB; `available` is false when the browser blocks storage. */
export function useHistory() {
  const history = useMemo(() => (typeof indexedDB === "undefined" ? null : new History(createIdbStore())), []);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [available, setAvailable] = useState(history !== null);

  useEffect(() => {
    history
      ?.list()
      .then(setEntries)
      .catch(() => setAvailable(false));
  }, [history]);

  const add = useCallback(
    (entry: HistoryEntry) => {
      // Show the take immediately; persistence failure only disables history, never the playground.
      setEntries((prev) => [entry, ...prev].slice(0, 20));
      history?.add(entry).then(setEntries).catch(() => setAvailable(false));
    },
    [history],
  );

  const remove = useCallback(
    (id: string) => {
      setEntries((prev) => prev.filter((e) => e.id !== id));
      history?.remove(id).catch(() => setAvailable(false));
    },
    [history],
  );

  return { entries, available, add, remove };
}
