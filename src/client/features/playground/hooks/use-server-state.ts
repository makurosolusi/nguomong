import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getJson, parseAssets, parseMeta, parseReady, type Meta, type ReadyView } from "../lib/api";
import { DEFAULT_SETTINGS, FALLBACK_LANGS, MAX_INPUT_CHARS, SPEED_RANGE, STEPS_RANGE, VOICE_IDS } from "../lib/settings";

const READY_POLL_MS = 2000;
const API_KEY_STORAGE = "nguomong.apiKey";

const { voice, lang, steps, speed, format } = DEFAULT_SETTINGS;
/** Used until /api/meta answers, and when it is unreachable or off-contract. */
const FALLBACK_META: Meta = {
  version: "",
  engine: "",
  voices: VOICE_IDS.map((id) => ({ id, gender: id.startsWith("F") ? "female" : "male" })),
  langs: [...FALLBACK_LANGS],
  defaults: { voice, lang, steps, speed, format },
  limits: { maxInput: MAX_INPUT_CHARS, steps: [STEPS_RANGE.min, STEPS_RANGE.max], speed: [SPEED_RANGE.min, SPEED_RANGE.max] },
  aliases: {},
  auth: { required: false, google: false, signupDisabled: false },
};

/** GET /api/meta once; falls back to safe defaults when the endpoint is unreachable. */
export function useMeta(): Meta & { loaded: boolean } {
  const [state, setState] = useState<{ meta: Meta; loaded: boolean }>({ meta: FALLBACK_META, loaded: false });
  useEffect(() => {
    const ctl = new AbortController();
    getJson("/api/meta", ctl.signal)
      .then((json) => setState({ meta: parseMeta(json) ?? FALLBACK_META, loaded: true }))
      .catch(() => setState({ meta: FALLBACK_META, loaded: !ctl.signal.aborted }));
    return () => ctl.abort();
  }, []);
  return { ...state.meta, loaded: state.loaded };
}

export interface ReadyInfo {
  /** null until the first answer arrives. */
  state: ReadyView | null;
  refresh: () => void;
}

/** Tracks engine readiness: polls /api/ready and follows /api/assets/events for live download progress. */
export function useReady(): ReadyInfo {
  const [state, setState] = useState<ReadyView | null>(null);
  const live = useRef(true);

  const refresh = useCallback(() => {
    getJson("/api/ready")
      .then((json) => {
        const next = parseReady(json);
        if (live.current && next) setState(next);
      })
      .catch((err: unknown) => {
        if (!live.current) return;
        // A server without /api/ready (404) has no warm-up phase to show; anything else may be a restart in progress.
        const noEndpoint = err instanceof ApiError && err.status === 404;
        if (noEndpoint) setState({ ready: true, assets: { ready: true, bytesDone: 0, bytesTotal: 0, bytesPerSec: 0, etaSec: null, state: "ready" }, engine: { state: "ready", workers: 0, warm: 0, queued: 0, active: 0 } });
      });
  }, []);

  const ready = state?.ready ?? false;
  useEffect(() => {
    live.current = true;
    refresh();
    if (ready) return () => void (live.current = false);
    const timer = setInterval(refresh, READY_POLL_MS);
    const events = typeof EventSource === "undefined" ? null : new EventSource("/api/assets/events");
    if (events) {
      // Each frame is the `assets` object; the server closes the stream once assets are ready (stop EventSource's auto-reconnect).
      events.onmessage = (e: MessageEvent<string>) => {
        let assets: ReturnType<typeof parseAssets> = null;
        try {
          assets = parseAssets(JSON.parse(e.data));
        } catch {
          // A malformed progress frame is skipped; the 2 s poll still reports truth.
        }
        if (!assets) return;
        setState((s) => (s ? { ...s, assets } : s));
        if (assets.ready) events.close();
      };
    }
    return () => {
      live.current = false;
      clearInterval(timer);
      events?.close();
    };
  }, [ready, refresh]);

  return { state, refresh };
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
