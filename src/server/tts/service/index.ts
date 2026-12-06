import { SpeechPipeline, type Piece, type SpeakRequest, type SpeechEngine } from "./pipeline";

export { EmptyInputError, MAX_CHUNKS_PER_REQUEST, TooManyChunksError, type SpeakRequest, type SpeechEngine } from "./pipeline";

/** Called once when the client goes away mid-stream, with the chunks already synthesized and the body bytes handed to the HTTP layer. */
export type CancelHook = (chunksDone: number, bytes: number) => void;

/** How a response body ended. `error` means the stream failed after the headers were sent (the client sees a truncated body). */
export interface StreamEnd {
  outcome: "complete" | "error";
  chunks: number;
  bytes: number;
  error?: unknown;
}

/** Called once when the stream finishes by itself (complete or failed); not called after a client cancel (see CancelHook). */
export type EndHook = (end: StreamEnd) => void;

/** True for the AbortError the engine/pipeline raise when the client gave up. */
export const isAbortError = (err: unknown): boolean => err instanceof DOMException && err.name === "AbortError";

export interface SpeakResult {
  contentType: string;
  /** Sample rate of the bytes in the body (24000 for pcm). */
  sampleRate: number;
  stream: ReadableStream<Uint8Array>;
  /** Exact time the first chunk waited for a free worker (0 if the engine does not report job starts). */
  queueMs: number;
  chunks: number;
}

const enc = new TextEncoder();

type Emit = (piece: Piece, first: boolean) => Uint8Array[];

/** Pull-driven stream over the pipeline: the next chunk is only joined/encoded when the consumer wants more bytes. */
function toStream(pipeline: SpeechPipeline, first: Piece, emit: Emit, tail: () => Uint8Array[], onCancel?: CancelHook, onEnd?: EndHook): ReadableStream<Uint8Array> {
  let cancelled = false;
  let bytes = 0;
  const gone = () => {
    if (cancelled) return;
    cancelled = true;
    pipeline.cancel();
    onCancel?.(pipeline.chunksDone, bytes);
  };
  const send = (c: ReadableStreamDefaultController<Uint8Array>, b: Uint8Array) => {
    bytes += b.length;
    c.enqueue(b);
  };
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const b of emit(first, true)) send(c, b);
    },
    async pull(c) {
      try {
        // A pull that enqueues nothing is never called again, so keep going until bytes flow or the source ends.
        for (let queued = false; !queued; ) {
          const piece = await pipeline.next();
          if (!piece) {
            for (const b of tail()) send(c, b);
            c.close();
            return onEnd?.({ outcome: "complete", chunks: pipeline.chunksDone, bytes });
          }
          for (const b of emit(piece, false)) {
            send(c, b);
            queued = true;
          }
        }
      } catch (err) {
        if (isAbortError(err)) gone();
        else {
          pipeline.cancel();
          onEnd?.({ outcome: "error", chunks: pipeline.chunksDone, bytes, error: err });
        }
        c.error(err);
      }
    },
    cancel: gone,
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
  const { pipeline, queueMs } = await SpeechPipeline.start(engine, req, signal);
  const first = (await pipeline.next()) as Piece;
  return { pipeline, first, queueMs };
}

/** Raw audio stream: format header, then audio bytes as each chunk is synthesized. Abort/cancel stops outstanding synths. */
export async function speak(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal, onCancel?: CancelHook, onEnd?: EndHook): Promise<SpeakResult> {
  const { pipeline, first, queueMs } = await open(engine, req, signal);
  const emit: Emit = (p, isFirst) => (isFirst ? [pipeline.header(), p.bytes] : [p.bytes]).filter(nonEmpty);
  return {
    contentType: pipeline.contentType, sampleRate: pipeline.sampleRate, queueMs, chunks: pipeline.chunkCount,
    stream: toStream(pipeline, first, emit, () => [], onCancel, onEnd),
  };
}

const sse = (payload: unknown) => enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

/**
 * OpenAI-style SSE: `nguomong.chunk` (extension, before each chunk's audio; `char_start`/`char_end` locate it in the original input), `speech.audio.delta` (base64 audio;
 * the first delta carries the WAV header) and a final `speech.audio.done`.
 */
export async function speakSse(engine: SpeechEngine, req: SpeakRequest, signal?: AbortSignal, onCancel?: CancelHook, onEnd?: EndHook): Promise<SpeakResult> {
  const { pipeline, first, queueMs } = await open(engine, req, signal);
  const emit: Emit = (p, isFirst) => {
    const out: Uint8Array[] = [];
    if (p.meta) out.push(sse({ type: "nguomong.chunk", index: p.meta.index, text: p.meta.text, start_ms: p.meta.startMs, duration_ms: p.meta.durationMs, char_start: p.meta.charStart, char_end: p.meta.charEnd }));
    const audio = isFirst ? concat(pipeline.header(), p.bytes) : p.bytes;
    if (audio.length > 0) out.push(sse({ type: "speech.audio.delta", audio: b64(audio) }));
    return out;
  };
  const chars = req.input.length;
  return {
    contentType: "text/event-stream", sampleRate: pipeline.sampleRate, queueMs, chunks: pipeline.chunkCount,
    stream: toStream(pipeline, first, emit, () => [
      sse({ type: "speech.audio.done", usage: { input_tokens: chars, output_tokens: 0, total_tokens: chars } }),
    ], onCancel, onEnd),
  };
}
