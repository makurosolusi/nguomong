import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getJson, parseMeta, parseReady, type Meta, type ReadyState } from "../lib/api";
import { FALLBACK_LANGS, MAX_INPUT_CHARS } from "../lib/settings";

const READY_POLL_MS = 2000;
const API_KEY_STORAGE = "nguomong.apiKey";

const DEFAULT_META: Meta = { authRequired: false, langs: [...FALLBACK_LANGS], maxInputChars: MAX_INPUT_CHARS, version: null };

/** GET /api/meta once; falls back to safe defaults when the endpoint is unreachable. */
export function useMeta(): Meta & { loaded: boolean } {
  const [state, setState] = useState<{ meta: Meta; loaded: boolean }>({ meta: DEFAULT_META, loaded: false });
  useEffect(() => {
    const ctl = new AbortController();
    getJson("/api/meta", ctl.signal)
      .then((json) => setState({ meta: parseMeta(json), loaded: true }))
      .catch(() => setState({ meta: DEFAULT_META, loaded: !ctl.signal.aborted }));
    return () => ctl.abort();
  }, []);
  return { ...state.meta, loaded: state.loaded };
}

export interface ReadyInfo {
  /** null until the first answer arrives. */
  state: ReadyState | null;
  /** Latest download speed per file, from /api/assets/events. */
  speeds: Record<string, number>;
  refresh: () => void;
}

/** Tracks engine readiness: polls /api/ready and listens to /api/assets/events while assets are pending. */
export function useReady(): ReadyInfo {
  const [state, setState] = useState<ReadyState | null>(null);
  const [speeds, setSpeeds] = useState<Record<string, number>>({});
  const live = useRef(true);

  const refresh = useCallback(() => {
    getJson("/api/ready")
      .then((json) => live.current && setState(parseReady(json)))
      .catch((err: unknown) => {
        if (!live.current) return;
        // A server without /api/ready (404) has no warm-up phase to show; anything else may be a restart in progress.
        const noEndpoint = err instanceof ApiError && err.status === 404;
        setState((s) => (noEndpoint ? { ready: true, files: [] } : (s ?? { ready: false, files: [] })));
      });
  }, []);

  const ready = state?.ready ?? false;
  useEffect(() => {
    live.current = true;
    refresh();
    if (ready) return () => void (live.current = false);
    const timer = setInterval(refresh, READY_POLL_MS);
    const events = typeof EventSource === "undefined" ? null : new EventSource("/api/assets/events");
    const onFrame = (e: MessageEvent<string>) => {
      try {
        const data: unknown = JSON.parse(e.data);
        if (typeof data !== "object" || data === null) return;
        const p = data as Record<string, unknown>;
        if (typeof p.path === "string" && typeof p.bytesPerSec === "number") {
          const { path, bytesPerSec } = p as { path: string; bytesPerSec: number };
          setSpeeds((s) => ({ ...s, [path]: bytesPerSec }));
        }
        if (Array.isArray(p.files) || typeof p.ready === "boolean") setState(parseReady(data));
      } catch {
        // A malformed progress frame is skipped; the 2 s poll still reports truth.
      }
    };
    // The server may send unnamed frames or name them by kind; accept all of them.
    for (const name of ["message", "progress", "status"]) events?.addEventListener(name, onFrame as EventListener);
    return () => {
      live.current = false;
      clearInterval(timer);
      events?.close();
    };
  }, [ready, refresh]);

  return { state, speeds, refresh };
}

/** API key kept for the tab only (sessionStorage), per SPEC §6. */
export function useApiKey() {
  const [key, setKeyState] = useState<string | null>(() => sessionStorage.getItem(API_KEY_STORAGE));
  const setKey = useCallback((value: string | null) => {
    if (value) sessionStorage.setItem(API_KEY_STORAGE, value);
    else sessionStorage.removeItem(API_KEY_STORAGE);
    setKeyState(value);
  }, []);
  return [key, setKey] as const;
}
