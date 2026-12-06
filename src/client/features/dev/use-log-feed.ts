import { useCallback, useEffect, useRef, useState } from "react";
import { devRequest } from "./dev.api";
import { logsQuery, mergeById } from "./dev.logic";
import type { LogItem, LogLevel, Page } from "./dev.types";

export const LOG_POLL_MS = 2000;
export const LOG_ROW_CAP = 500;
const PAGE = 100;

interface Filters {
  level?: LogLevel;
  q: string;
}

/**
 * Log lines newest first. The API only pages backwards (`cursor` = older than), so the live tail re-reads the newest page
 * and merges by id, while "older" follows the cursor of the oldest page fetched.
 */
export function useLogFeed(filters: Filters, live: boolean, paused: boolean) {
  const [items, setItems] = useState<LogItem[]>([]);
  const [older, setOlder] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const generation = useRef(0); // bumps on filter change so a slow, stale response is dropped

  const head = useCallback(
    async (reset: boolean) => {
      const gen = reset ? ++generation.current : generation.current;
      try {
        const page = await devRequest<Page<LogItem>>("GET", `/api/dev/logs${logsQuery({ ...filters, limit: PAGE })}`);
        if (gen !== generation.current) return;
        setItems((cur) => mergeById(reset ? [] : cur, page.items, LOG_ROW_CAP));
        if (reset) setOlder(page.nextCursor);
        setState("ready");
        setError(null);
      } catch (e) {
        if (gen !== generation.current) return;
        setError(e instanceof Error ? e.message : String(e));
        setState((s) => (s === "loading" ? "error" : s));
      }
    },
    [filters],
  );

  useEffect(() => {
    setState("loading");
    void head(true);
  }, [head]);

  useEffect(() => {
    if (!live || paused) return;
    const id = setInterval(() => void head(false), LOG_POLL_MS);
    return () => clearInterval(id);
  }, [live, paused, head]);

  const loadOlder = async () => {
    if (older === null || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await devRequest<Page<LogItem>>("GET", `/api/dev/logs${logsQuery({ ...filters, cursor: older, limit: PAGE })}`);
      setItems((cur) => mergeById(cur, page.items, LOG_ROW_CAP));
      setOlder(page.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingOlder(false);
    }
  };

  return { items, state, error, hasOlder: older !== null && items.length < LOG_ROW_CAP, loadingOlder, loadOlder, refresh: () => void head(true) };
}
