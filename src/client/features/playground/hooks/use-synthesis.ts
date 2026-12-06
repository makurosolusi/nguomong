import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import i18n from "../../../i18n";
import { ApiError } from "../lib/api";
import type { ChunkInfo } from "../lib/highlight";
import type { HistoryEntry, HistoryMetrics } from "../lib/history-store";
import { PcmPlayer } from "../lib/player";
import { S16Decoder } from "../lib/pcm";
import { runSpeech } from "../lib/run-speech";
import type { Settings } from "../lib/settings";

export type Phase = "idle" | "connecting" | "streaming" | "done" | "stopped" | "retrying" | "interrupted" | "error";

export interface Take {
  player: PcmPlayer;
  text: string;
  settings: Settings;
  chunks: ChunkInfo[];
  metrics: HistoryMetrics | null;
  pcm: Uint8Array | null;
  sampleRate: number;
}

export interface SynthesisHooks {
  apiKey: string | null;
  onSaved: (entry: HistoryEntry) => void;
  onNotReady: () => void;
  onUnauthorized: () => void;
}

const MAX_BUSY_RETRIES = 6;
const DEFAULT_RETRY_SEC = 3;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(new DOMException("Aborted", "AbortError"))), { once: true });
  });

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Owns one generation at a time: run, auto-retry on 429, stop, and load past takes. */
export function useSynthesis(hooks: SynthesisHooks) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [take, setTake] = useState<Take | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryIn, setRetryIn] = useState(0);
  const ctl = useRef<AbortController | null>(null);
  const takeRef = useRef<Take | null>(null);
  const retryRef = useRef<(text: string, settings: Settings) => Promise<void>>(async () => {});
  const cb = useRef(hooks);
  cb.current = hooks;

  const swapTake = useCallback((next: Take | null) => {
    void takeRef.current?.player.close();
    takeRef.current = next;
    setTake(next);
  }, []);

  useEffect(() => () => void takeRef.current?.player.close(), []);

  const patch = useCallback((p: Partial<Take>) => {
    if (!takeRef.current) return;
    takeRef.current = { ...takeRef.current, ...p };
    setTake(takeRef.current);
  }, []);

  const generate = useCallback(
    async (text: string, settings: Settings) => {
      if (ctl.current) return; // never a double-submit
      const controller = new AbortController();
      ctl.current = controller;
      setError(null);
      setPhase("connecting");
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await runSpeech({
              text,
              settings,
              apiKey: cb.current.apiKey,
              signal: controller.signal,
              onPlayer: (player) =>
                swapTake({ player, text, settings, chunks: [], metrics: null, pcm: null, sampleRate: player.sampleRate }),
              onChunk: (chunks) => patch({ chunks }),
              onFirstAudio: () => setPhase("streaming"),
            });
            patch({ pcm: result.pcm, chunks: result.chunks, metrics: result.metrics, sampleRate: result.sampleRate });
            if (!result.complete) {
              // A truncated take is not saved to history: it would look finished but cut off. The audio already
              // played stays in the player; the user can retry from the toast.
              setPhase("interrupted");
              toast.error(i18n.t("errors.interrupted"), {
                action: { label: i18n.t("errors.retry"), onClick: () => void retryRef.current(text, settings) },
              });
              return;
            }
            setPhase("done");
            const entry: HistoryEntry = {
              id: crypto.randomUUID(),
              createdAt: Date.now(),
              text,
              settings,
              metrics: result.metrics,
              chunks: result.chunks,
              sampleRate: result.sampleRate,
              pcm: new Blob([result.pcm as BlobPart]),
            };
            cb.current.onSaved(entry);
            return;
          } catch (err) {
            if (!(err instanceof ApiError && err.status === 429 && attempt < MAX_BUSY_RETRIES)) throw err;
            let left = err.retryAfterSec ?? DEFAULT_RETRY_SEC;
            setPhase("retrying");
            while (left > 0) {
              setRetryIn(left);
              await wait(1000, controller.signal);
              left--;
            }
            setPhase("connecting");
          }
        }
      } catch (err) {
        if (isAbort(err)) {
          setPhase("stopped");
          void takeRef.current?.player.pause();
          return;
        }
        setPhase("error");
        if (err instanceof ApiError) {
          if (err.status === 503) cb.current.onNotReady();
          if (err.status === 401) cb.current.onUnauthorized();
          setError(
            err.status === 503
              ? i18n.t("errors.notReady")
              : err.status === 401
                ? i18n.t("errors.unauthorized")
                : i18n.t("errors.generic", { message: err.message }),
          );
        } else {
          setError(err instanceof TypeError ? i18n.t("errors.network") : i18n.t("errors.generic", { message: String(err) }));
        }
      } finally {
        ctl.current = null;
        setRetryIn(0);
      }
    },
    [patch, swapTake],
  );

  retryRef.current = generate;

  const stop = useCallback(() => ctl.current?.abort(), []);

  /** Replays a stored take through a fresh player. */
  const load = useCallback(
    async (entry: HistoryEntry) => {
      ctl.current?.abort();
      const bytes = new Uint8Array(await entry.pcm.arrayBuffer());
      const player = new PcmPlayer(entry.sampleRate);
      swapTake({
        player,
        text: entry.text,
        settings: entry.settings,
        chunks: entry.chunks,
        metrics: entry.metrics,
        pcm: bytes,
        sampleRate: entry.sampleRate,
      });
      setError(null);
      setPhase("done");
      player.push(new S16Decoder().push(bytes));
      player.finish();
    },
    [swapTake],
  );

  return { phase, take, error, retryIn, generating: phase === "connecting" || phase === "streaming" || phase === "retrying", generate, stop, load };
}
