import { isServerEncoded } from "./download";
import { postSpeech, speechPayload } from "./api";
import type { ChunkInfo } from "./highlight";
import type { HistoryMetrics } from "./history-store";
import { PcmPlayer } from "./player";
import { base64ToBytes, concatBytes, PCM_RATE, parseWav, S16Decoder } from "./pcm";
import type { Settings } from "./settings";
import { readSse } from "./sse";
import { SpeechEventSchema } from "../../../../shared/ops.schema";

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

const headerNumber = (header: string | null): number | null => {
  const n = header === null ? NaN : Number(header);
  return Number.isFinite(n) ? n : null;
};

/** Runs one synthesis (SSE streaming or whole file) and feeds the player as audio arrives. */
export async function runSpeech(input: RunInput): Promise<RunResult> {
  const { text, apiKey, signal } = input;
  // Playback needs raw samples; Opus/MP3 are only produced on download (see exportTake).
  const settings = isServerEncoded(input.settings.format) ? { ...input.settings, format: "wav" as const } : input.settings;
  const player = new PcmPlayer(PCM_RATE);
  input.onPlayer(player);
  const t0 = performance.now();
  try {
    const res = await postSpeech(speechPayload(text, settings, settings.stream ? "sse" : "file"), apiKey, signal);
    const queueWaitMs = headerNumber(res.headers.get("x-queue-ms"));
    const parts: Uint8Array[] = [];
    const chunks: ChunkInfo[] = [];
    let ttfaMs = 0;
    let sampleRate = headerNumber(res.headers.get("x-audio-sample-rate")) ?? PCM_RATE;
    player.sampleRate = sampleRate;

    if (settings.stream && res.body) {
      const decoder = new S16Decoder();
      for await (const ev of readSse(res.body)) {
        const parsed = SpeechEventSchema.safeParse(JSON.parse(ev.data));
        if (!parsed.success) continue; // unknown extension events are ignored, as OpenAI clients do
        const data = parsed.data;
        if (data.type === "speech.audio.delta") {
          if (ttfaMs === 0) {
            ttfaMs = performance.now() - t0;
            input.onFirstAudio();
          }
          const bytes = base64ToBytes(data.audio);
          parts.push(bytes);
          player.push(decoder.push(bytes));
        } else if (data.type === "nguomong.chunk") {
          chunks.push({ text: data.text, startSec: data.start_ms / 1000, charStart: data.char_start, charEnd: data.char_end });
          input.onChunk([...chunks]);
        } else break; // speech.audio.done
      }
    } else {
      const bytes = new Uint8Array(await res.arrayBuffer());
      ttfaMs = performance.now() - t0;
      input.onFirstAudio();
      const wav = settings.format === "wav" ? parseWav(bytes) : { sampleRate, pcm: bytes };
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
