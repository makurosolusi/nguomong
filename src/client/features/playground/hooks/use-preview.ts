import { useCallback, useEffect, useRef, useState } from "react";
import { postSpeech, speechPayload } from "../lib/api";
import { PcmPlayer } from "../lib/player";
import { PCM_RATE, S16Decoder } from "../lib/pcm";
import { DEFAULT_SETTINGS, type VoiceId } from "../lib/settings";

const PREVIEW_STEPS = 4; // few steps = fast preview; quality is not the point here
const cache = new Map<string, Float32Array<ArrayBuffer>>();

export interface PreviewState {
  voice: VoiceId | null;
  loading: boolean;
}

/** Plays short, cached voice samples for the cards. Failure reports through `onError` once per attempt. */
export function usePreview(apiKey: string | null, onError: () => void) {
  const [state, setState] = useState<PreviewState>({ voice: null, loading: false });
  const playerRef = useRef<PcmPlayer | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const [player, setPlayer] = useState<PcmPlayer | null>(null);
  const errorCb = useRef(onError);
  errorCb.current = onError;

  const stop = useCallback(() => {
    ctl.current?.abort();
    ctl.current = null;
    void playerRef.current?.close();
    playerRef.current = null;
    setPlayer(null);
    setState({ voice: null, loading: false });
  }, []);

  const play = useCallback(
    async (voice: VoiceId, lang: string, text: string) => {
      stop();
      const controller = new AbortController();
      ctl.current = controller;
      setState({ voice, loading: true });
      const key = `${voice}:${lang}:${text}`;
      try {
        let samples = cache.get(key);
        if (!samples) {
          const settings = { ...DEFAULT_SETTINGS, voice, lang, steps: PREVIEW_STEPS, format: "pcm" as const };
          const res = await postSpeech(speechPayload(text, settings, "file"), apiKey, controller.signal);
          samples = new S16Decoder().push(new Uint8Array(await res.arrayBuffer()));
          cache.set(key, samples);
        }
        if (controller.signal.aborted) return;
        const p = new PcmPlayer(PCM_RATE);
        playerRef.current = p;
        setPlayer(p);
        p.push(samples);
        p.finish();
        setState({ voice, loading: false });
        setTimeout(() => playerRef.current === p && stop(), p.duration * 1000 + 250);
      } catch {
        if (controller.signal.aborted) return;
        setState({ voice: null, loading: false });
        errorCb.current();
      }
    },
    [apiKey, stop],
  );

  useEffect(() => stop, [stop]);

  return { ...state, player, play, stop };
}
