import { ChunkJoiner, createEncoder, OUTPUT_RATE, type AudioFormat, type Encoder } from "../audio";
import type { SynthRequest, VoiceId } from "../engine";
import { prepare, type Chunk, type NormalizeLevel } from "../text";
import { chunkSpans, type Span } from "./offsets";

/** The slice of TtsEngine the service needs; tests inject a fake. */
export interface SpeechEngine {
  readonly sampleRate: number;
  synth(req: SynthRequest, signal?: AbortSignal, onStart?: () => void): Promise<Float32Array>;
  stats(): { workers: number; warm: number; queued: number; active: number };
}

export interface SpeakRequest {
  input: string;
  voice: VoiceId;
  lang: string;
  steps: number;
  speed: number;
  seed?: number;
  normalize: NormalizeLevel;
  format: AudioFormat;
}

/** Output of one text chunk. `meta` is absent on the final flush piece. */
export interface Piece {
  bytes: Uint8Array;
  meta?: { index: number; text: string; startMs: number; durationMs: number; charStart: number; charEnd: number };
}

export class EmptyInputError extends Error {}

/** Most chunks one request may synthesize; bounds the engine time a single 4096-char input can claim (digit runs split into ~125). */
export const MAX_CHUNKS_PER_REQUEST = 64;

export class TooManyChunksError extends Error {
  constructor(readonly chunks: number) {
    super(`input splits into ${chunks} chunks; the limit is ${MAX_CHUNKS_PER_REQUEST}`);
  }
}

/**
 * Chunked synthesis with one chunk of look-ahead: chunk n+1 is submitted as soon as chunk n has been
 * synthesized, so the engine works on it while chunk n is being sent to the client.
 * `start` resolves after the first chunk is ready, so queue-full and timeout errors surface before any
 * HTTP header is written.
 */
export class SpeechPipeline {
  readonly contentType: string;
  readonly sampleRate: number;
  private readonly joiner: ChunkJoiner;
  private readonly encoder: Encoder;
  private readonly ctl = new AbortController();
  private queueMs = 0;
  private pending?: Promise<Float32Array>;
  private index = 0;
  private cursorMs = 0;
  private first?: Piece;
  private flushed = false;

  private constructor(
    private readonly engine: SpeechEngine,
    private readonly req: SpeakRequest,
    private readonly chunks: Chunk[],
    private readonly spans: Span[],
    external?: AbortSignal,
  ) {
    this.encoder = createEncoder(req.format, engine.sampleRate);
    this.joiner = new ChunkJoiner({ sampleRate: engine.sampleRate });
    this.contentType = this.encoder.contentType;
    this.sampleRate = req.format === "wav" ? engine.sampleRate : OUTPUT_RATE; // wav keeps the engine rate; every other encoder resamples to OUTPUT_RATE
    if (external?.aborted) this.ctl.abort(external.reason);
    else external?.addEventListener("abort", () => this.ctl.abort(external.reason), { once: true });
  }

  /** Prepares the text, synthesizes chunk 0 and returns the pipeline, how long chunk 0 took and how long it queued (0 if the engine does not report starts). */
  static async start(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal): Promise<{ pipeline: SpeechPipeline; firstMs: number; queueMs: number }> {
    const chunks = prepare(req.input, req.lang, req.normalize);
    if (chunks.length === 0) throw new EmptyInputError("input has no speakable text");
    if (chunks.length > MAX_CHUNKS_PER_REQUEST) throw new TooManyChunksError(chunks.length);
    const p = new SpeechPipeline(engine, req, chunks, chunkSpans(req.input, req.lang, req.normalize, chunks), signal);
    const t0 = performance.now();
    p.pending = p.submit(0, () => (p.queueMs = Math.round(performance.now() - t0)));
    try {
      p.first = p.consume(await p.pending);
    } catch (err) {
      p.cancel();
      throw err;
    }
    return { pipeline: p, firstMs: performance.now() - t0, queueMs: p.queueMs };
  }

  /** Chunks synthesized so far. */
  get chunksDone(): number {
    return this.index;
  }

  get chunkCount(): number {
    return this.chunks.length;
  }

  /** Bytes that must precede the audio (the streaming WAV header; empty for pcm). */
  header(): Uint8Array {
    return this.encoder.header();
  }

  /** Next piece in order, the final flush, then null. Rejects if a chunk failed. */
  async next(): Promise<Piece | null> {
    if (this.first) {
      const f = this.first;
      this.first = undefined;
      return f;
    }
    if (this.index < this.chunks.length) {
      const pending = this.pending as Promise<Float32Array>;
      return this.consume(await pending);
    }
    if (this.flushed) return null;
    this.flushed = true;
    const tail = this.encoder.encode(this.joiner.end());
    const rest = this.encoder.flush();
    const bytes = new Uint8Array(tail.length + rest.length);
    bytes.set(tail);
    bytes.set(rest, tail.length);
    return { bytes };
  }

  /** Aborts outstanding synthesis (client disconnect). */
  cancel(): void {
    this.ctl.abort(new DOMException("client disconnected", "AbortError"));
  }

  private submit(i: number, onStart?: () => void): Promise<Float32Array> {
    const { voice, lang, steps, speed, seed } = this.req;
    const p = this.engine.synth({ text: (this.chunks[i] as Chunk).text, voice, lang, steps, speed, seed }, this.ctl.signal, onStart);
    p.catch(() => undefined); // surfaced through next(); avoids an unhandled rejection after cancel
    return p;
  }

  /** Joins + encodes chunk `index`, and submits chunk `index + 1` before returning. */
  private consume(pcm: Float32Array): Piece {
    const i = this.index++;
    const chunk = this.chunks[i] as Chunk;
    const span = this.spans[i] as Span;
    if (this.index < this.chunks.length) this.pending = this.submit(this.index);
    const rate = this.engine.sampleRate;
    const durationMs = (pcm.length / rate) * 1000;
    const startMs = this.cursorMs;
    this.cursorMs += durationMs + chunk.pauseAfterMs;
    const bytes = this.encoder.encode(this.joiner.push(pcm, chunk.pauseAfterMs));
    return { bytes, meta: { index: i, text: chunk.text, startMs: Math.round(startMs), durationMs: Math.round(durationMs), charStart: span.start, charEnd: span.end } };
  }
}
