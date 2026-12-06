import type { AnyElysia } from "elysia";
import { MODEL_STEPS, NATIVE_MODEL } from "../../shared/tts.schema";
import { ApiError, jsonResponse } from "../http/errors";
import { EngineTimeoutError, EngineUnavailableError, QueueFullError, VOICES } from "../tts/engine";
import { EmptyInputError, MAX_CHUNKS_PER_REQUEST, TooManyChunksError, isAbortError, speak, speakSse, type SpeakResult, type StreamEnd } from "../tts/service";
import { guard, type ApiContext } from "./context";
import { parseSpeech, readSpeechBody } from "./speech.parse";

const RETRY_AFTER_BUSY_SEC = 2;
const MODEL_CREATED = 1_765_000_000; // fixed: OpenAI clients only need a number
const STATUS_CLIENT_CLOSED = 499; // nginx convention: the client left before we answered
const GENDER = (id: string) => (id.startsWith("F") ? "female" : "male");

/** Maps engine failures to API errors; anything else is rethrown with the request context. */
function mapEngineError(err: unknown): never {
  if (err instanceof ApiError) throw err;
  if (err instanceof QueueFullError) throw ApiError.busy(RETRY_AFTER_BUSY_SEC);
  if (err instanceof EmptyInputError) throw ApiError.invalid("input has no speakable text.", "input");
  if (err instanceof TooManyChunksError) throw ApiError.invalid(`input is too long or too fragmented: it splits into ${err.chunks} chunks and the limit is ${MAX_CHUNKS_PER_REQUEST}. Send it in several requests.`, "input");
  if (err instanceof EngineUnavailableError) throw ApiError.notReady("The voice engine has no running worker. Check /api/ready.");
  if (err instanceof EngineTimeoutError) throw new ApiError(504, "server_error", "timeout", "Synthesis timed out.");
  throw err;
}

function audioHeaders(r: SpeakResult, requestId: string): Record<string, string> {
  return {
    "Content-Type": r.contentType,
    "Cache-Control": "no-store, no-transform", // audio must never be cached or gzipped by a proxy
    "X-Accel-Buffering": "no",
    "X-AI-Generated": "true",
    "X-TTS-Engine": NATIVE_MODEL,
    "X-Request-Id": requestId,
    "X-Queue-Ms": String(r.queueMs),
    "X-Audio-Sample-Rate": String(r.sampleRate),
  };
}

const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2; // s16le mono

/** Audio length from the bytes sent; only raw wav/pcm bodies are exact. ponytail: opus/mp3/SSE report 0 until the pipeline exposes its duration. */
function audioMsOf(format: string, sse: boolean, bytes: number, sampleRate: number): number {
  if (sse || sampleRate <= 0 || (format !== "wav" && format !== "pcm")) return 0;
  const pcmBytes = Math.max(bytes - (format === "wav" ? WAV_HEADER_BYTES : 0), 0);
  return Math.round((pcmBytes / BYTES_PER_SAMPLE / sampleRate) * 1000);
}

async function speech(req: Request, ctx: ApiContext): Promise<Response> {
  const principal = await guard(req, ctx);
  const { request, sse } = parseSpeech(await readSpeechBody(req), ctx.config);
  const engine = ctx.state.engine;
  if (!ctx.state.isReady() || !engine) throw ApiError.notReady("The voice engine is not ready yet. Check /api/ready.");
  const meta = ctx.meta(req);
  meta.fields = { chars: request.input.length, voice: request.voice, lang: request.lang, steps: request.steps, format: request.format, sse };
  const ms = () => Math.round(performance.now() - meta.startedAt);
  // One usage entry per request, whichever way it ends (finished, failed, cancelled).
  let usageDone = false;
  const recordUsage = (bytes: number, error: boolean) => {
    if (usageDone || principal.kind === "loopback") return; // loopback is development only and has no owner to bill
    usageDone = true;
    const audioMs = audioMsOf(request.format, sse, bytes, result?.sampleRate ?? 0);
    ctx.usage?.record({ subject: principal.subject, userId: principal.userId, chars: request.input.length, audioMs, error });
  };
  const logCancel = (chunks: number, bytes: number, status?: number) => {
    recordUsage(bytes, false);
    ctx.logger.info("request cancelled", { requestId: meta.id, chunks, bytes, ms: ms(), ...(status && { status }) });
  };
  // The access line is written when the headers go out, so how the body ended gets its own line (a truncated 200 is otherwise invisible).
  const logEnd = (end: StreamEnd) => {
    recordUsage(end.bytes, end.outcome === "error");
    return end.outcome === "complete"
      ? ctx.logger.info("response complete", { requestId: meta.id, chunks: end.chunks, bytes: end.bytes, ms: ms() })
      : ctx.logger.error("response stream failed", { requestId: meta.id, chunks: end.chunks, bytes: end.bytes, ms: ms(), error: end.error instanceof Error ? `${end.error.name}: ${end.error.message}` : String(end.error) });
  };
  let result: SpeakResult | undefined;
  try {
    result = await (sse ? speakSse : speak)(engine, request, req.signal, (chunks, bytes) => logCancel(chunks, bytes, STATUS_CLIENT_CLOSED), logEnd);
  } catch (err) {
    if (isAbortError(err) && req.signal.aborted) {
      logCancel(0, 0);
      return new Response(null, { status: STATUS_CLIENT_CLOSED }); // nobody is listening; only the access log reads this
    }
    recordUsage(0, true);
    return mapEngineError(err);
  }
  meta.fields = { ...meta.fields, chunks: result.chunks, queueMs: result.queueMs };
  return new Response(result.stream, { headers: audioHeaders(result, meta.id) });
}

/** OpenAI-compatible routes under /v1. */
export function registerV1(app: AnyElysia, ctx: ApiContext): AnyElysia {
  return app
    .post("/v1/audio/speech", ({ request }) => speech(request, ctx))
    .get("/v1/models", async ({ request }) => {
      await guard(request, ctx);
      const data = Object.keys(MODEL_STEPS).map((id) => ({ id, object: "model", created: MODEL_CREATED, owned_by: "nguomong" }));
      return jsonResponse({ object: "list", data });
    })
    .get("/v1/audio/voices", async ({ request }) => {
      await guard(request, ctx);
      const data = VOICES.map((id) => ({ id, object: "voice", gender: GENDER(id), sample_url: null }));
      return jsonResponse({ object: "list", data, aliases: ctx.config.ttsVoiceAliases });
    });
}
