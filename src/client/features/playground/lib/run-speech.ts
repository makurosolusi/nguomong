import { ApiError, postSpeech, speechPayload } from "./api";
import type { ChunkInfo } from "./highlight";
import type { HistoryMetrics } from "./history-store";
import { PcmPlayer } from "./player";
import { base64ToBytes, concatBytes, PCM_RATE, parseWav, S16Decoder } from "./pcm";
import type { Settings } from "./settings";
import { readSse } from "./sse";

export interface RunInput {
  text: string;
  settings: Settings;
  apiKey: string | null;
  signal: AbortSignal;
  /** Called synchronously (inside the user gesture) so the UI can bind to the player right away. */
  onPlayer: (player: PcmPlayer) => void;
  onChunk: (chunks: ChunkInfo[]) => void;
  /** Fired when the first audio sample arrives. */
  onFirstAudio: () => void;
}

export interface RunResult {
  pcm: Uint8Array;
  sampleRate: number;
  chunks: ChunkInfo[];
  metrics: HistoryMetrics;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const optNum = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function queueWaitFrom(header: string | null): number | null {
  const n = header === null ? NaN : Number(header);
  return Number.isFinite(n) ? n : null;
}

/** Runs one synthesis (SSE streaming or whole file) and feeds the player as audio arrives. */
export async function runSpeech(input: RunInput): Promise<RunResult> {
  const { text, settings, apiKey, signal } = input;
  const player = new PcmPlayer(PCM_RATE);
  input.onPlayer(player);
  const t0 = performance.now();
  try {
    const res = await postSpeech(speechPayload(text, settings, settings.stream ? "sse" : "file"), apiKey, signal);
    let queueWaitMs = queueWaitFrom(res.headers.get("x-queue-wait-ms"));
    const parts: Uint8Array[] = [];
    const chunks: ChunkInfo[] = [];
    let ttfaMs = 0;
    let sampleRate = PCM_RATE;

    if (settings.stream && res.body) {
      const decoder = new S16Decoder();
      for await (const ev of readSse(res.body)) {
        const data: unknown = JSON.parse(ev.data);
        const name = ev.event !== "message" ? ev.event : isRecord(data) && typeof data.type === "string" ? data.type : "";
        if (!isRecord(data)) continue;
        if (name === "speech.audio.delta" && typeof data.audio === "string") {
          if (ttfaMs === 0) {
            ttfaMs = performance.now() - t0;
            input.onFirstAudio();
          }
          const bytes = base64ToBytes(data.audio);
          parts.push(bytes);
          player.push(decoder.push(bytes));
        } else if (name === "nguomong.chunk") {
          queueWaitMs ??= optNum(data.queue_wait_ms) ?? null;
          chunks.push({ text: typeof data.text === "string" ? data.text : "", startSec: player.duration, start: optNum(data.start), end: optNum(data.end) });
          input.onChunk([...chunks]);
        } else if (name === "error" && isRecord(data.error)) {
          const e = data.error;
          throw new ApiError(typeof e.message === "string" ? e.message : "Stream failed", 500, typeof e.code === "string" ? e.code : null, null);
        } else if (name === "speech.audio.done") break;
      }
    } else {
      const bytes = new Uint8Array(await res.arrayBuffer());
      ttfaMs = performance.now() - t0;
      input.onFirstAudio();
      const wav = settings.format === "wav" ? parseWav(bytes) : { sampleRate: PCM_RATE, pcm: bytes };
      sampleRate = wav.sampleRate;
      player.sampleRate = sampleRate;
      parts.push(wav.pcm);
      player.push(new S16Decoder().push(wav.pcm));
    }
    player.finish();
    return {
      pcm: concatBytes(parts),
      sampleRate,
      chunks,
      metrics: { queueWaitMs, ttfaMs, totalMs: performance.now() - t0, audioSec: player.duration },
    };
  } catch (err) {
    player.finish();
    throw err;
  }
}
