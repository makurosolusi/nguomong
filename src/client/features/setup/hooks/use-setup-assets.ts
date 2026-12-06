import { useCallback, useEffect, useRef, useState } from "react";
import type { AssetsView } from "../../../../shared/ops.schema";
import { ASSETS_EVENTS_URL, parseAssetsFrame, pullAssets } from "../lib/api";

export interface SetupAssets {
  /** null until the first frame arrives. */
  assets: AssetsView | null;
  /** True while a (re)start request is in flight. */
  starting: boolean;
  /** Message of the last failed start request, if any. */
  startError: string | null;
  /** Starts or restarts the model download. */
  pull: () => Promise<void>;
}

/** Follows the model download over SSE once `enabled`, and starts it by itself when nothing has been downloaded yet. */
export function useSetupAssets(enabled: boolean): SetupAssets {
  const [assets, setAssets] = useState<AssetsView | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // Bumped on every (re)start so the stream reconnects even when the server closed the previous one.
  const [epoch, setEpoch] = useState(0);
  const autoStarted = useRef(false);

  const pull = useCallback(async () => {
    setStarting(true);
    setStartError(null);
    try {
      await pullAssets();
      setEpoch((e) => e + 1);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const events = new EventSource(ASSETS_EVENTS_URL);
    events.onmessage = (e: MessageEvent<string>) => {
      const frame = parseAssetsFrame(e.data);
      if (!frame) return; // a malformed frame is skipped; the next one carries the truth
      setAssets(frame);
      if (frame.ready) events.close(); // the server ends the stream when ready; stop EventSource's auto-reconnect
    };
    return () => events.close();
  }, [enabled, epoch]);

  useEffect(() => {
    if (enabled && assets?.state === "missing" && !autoStarted.current) {
      autoStarted.current = true;
      void pull();
    }
  }, [enabled, assets?.state, pull]);

  return { assets, starting, startError, pull };
}
