import { SpeechPipeline, type Piece, type SpeakRequest, type SpeechEngine } from "./pipeline";

export { EmptyInputError, type SpeakRequest, type SpeechEngine } from "./pipeline";

export interface SpeakResult {
  contentType: string;
  /** Sample rate of the bytes in the body (24000 for pcm). */
  sampleRate: number;
  stream: ReadableStream<Uint8Array>;
  /** Estimated time the first chunk waited for a free worker. Known once the first chunk is synthesized. */
  queueMs: number;
  chunks: number;
}

const enc = new TextEncoder();
const EMA_WEIGHT = 0.3;
/** Per-engine moving average of first-chunk latency when no worker was busy: the baseline that queue wait is measured against. */
const baseline = new WeakMap<object, number>();

/** The engine does not report when a job leaves the queue, so queue wait = first-chunk latency above the idle baseline. */
function estimateQueueMs(engine: SpeechEngine, busyAtSubmit: boolean, firstMs: number): number {
  const base = baseline.get(engine);
  if (!busyAtSubmit) {
    baseline.set(engine, base === undefined ? firstMs : base + (firstMs - base) * EMA_WEIGHT);
    return 0;
  }
  return Math.max(0, Math.round(firstMs - (base ?? firstMs)));
}

type Emit = (piece: Piece, first: boolean) => Uint8Array[];

/** Pull-driven stream over the pipeline: the next chunk is only joined/encoded when the consumer wants more bytes. */
function toStream(pipeline: SpeechPipeline, first: Piece, emit: Emit, tail: () => Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const b of emit(first, true)) c.enqueue(b);
    },
    async pull(c) {
      try {
        // A pull that enqueues nothing is never called again, so keep going until bytes flow or the source ends.
        for (let queued = false; !queued; ) {
          const piece = await pipeline.next();
          if (!piece) {
            for (const b of tail()) c.enqueue(b);
            return c.close();
          }
          for (const b of emit(piece, false)) {
            c.enqueue(b);
            queued = true;
          }
        }
      } catch (err) {
        pipeline.cancel();
        c.error(err);
      }
    },
    cancel() {
      pipeline.cancel();
    },
  });
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

const nonEmpty = (b: Uint8Array) => b.length > 0;

async function open(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal) {
  const s = engine.stats();
  const busy = s.active >= s.workers || s.queued > 0;
  const { pipeline, firstMs } = await SpeechPipeline.start(engine, req, signal);
  const first = (await pipeline.next()) as Piece;
  return { pipeline, first, queueMs: estimateQueueMs(engine, busy, firstMs) };
}

/** Raw audio stream: format header, then audio bytes as each chunk is synthesized. Abort/cancel stops outstanding synths. */
export async function speak(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal): Promise<SpeakResult> {
  const { pipeline, first, queueMs } = await open(engine, req, signal);
  const emit: Emit = (p, isFirst) => (isFirst ? [pipeline.header(), p.bytes] : [p.bytes]).filter(nonEmpty);
  return {
    contentType: pipeline.contentType, sampleRate: pipeline.sampleRate, queueMs, chunks: pipeline.chunkCount,
    stream: toStream(pipeline, first, emit, () => []),
  };
}

const sse = (payload: unknown) => enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

/**
 * OpenAI-style SSE: `nguomong.chunk` (extension, before each chunk's audio), `speech.audio.delta` (base64 audio;
 * the first delta carries the WAV header) and a final `speech.audio.done`.
 */
export async function speakSse(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal): Promise<SpeakResult> {
  const { pipeline, first, queueMs } = await open(engine, req, signal);
  const emit: Emit = (p, isFirst) => {
    const out: Uint8Array[] = [];
    if (p.meta) out.push(sse({ type: "nguomong.chunk", index: p.meta.index, text: p.meta.text, start_ms: p.meta.startMs, duration_ms: p.meta.durationMs }));
    const audio = isFirst ? concat(pipeline.header(), p.bytes) : p.bytes;
    if (audio.length > 0) out.push(sse({ type: "speech.audio.delta", audio: b64(audio) }));
    return out;
  };
  const chars = req.input.length;
  return {
    contentType: "text/event-stream", sampleRate: pipeline.sampleRate, queueMs, chunks: pipeline.chunkCount,
    stream: toStream(pipeline, first, emit, () => [
      sse({ type: "speech.audio.done", usage: { input_tokens: chars, output_tokens: 0, total_tokens: chars } }),
    ]),
  };
}
