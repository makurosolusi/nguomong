/**
 * Dev-only mock of the nguomong HTTP contract (PLAN/phase-1-contracts.md) so the playground can be built and QA'd without the engine.
 *   bun src/client/dev/mock-server.ts
 * Flags (env): MOCK_PORT=3100, MOCK_AUTH=1 (needs Bearer "test"), MOCK_WARM=1 (simulate model download + engine load),
 *              MOCK_BUSY=1 (first two requests of each minute answer 429).
 * Nothing here is imported by the production entry points.
 */
import { Elysia } from "elysia";
import { MAX_INPUT_CHARS, SPEED_LIMITS, STEPS_LIMITS, SpeechRequestSchema } from "../../shared/tts.schema";
import type { AssetsView, EngineView, Meta } from "../../shared/ops.schema";
import { LANGS, VOICES } from "../../server/tts/engine/types";
import { WEB_ROUTES } from "../../server/web";
import { splitSentences, synthesize, toS16, wavFile } from "./mock-audio";

const PCM_RATE = 24000;
const WAV_RATE = 44100;
const MB = 1_048_576;
const MODEL_BYTES = 401 * MB;
const DOWNLOAD_BPS = 18 * MB;
const ENGINE_LOAD_MS = 2500;
const SLICE_SEC = 0.25;
const GEN_SPEED = 3.2; // generate 3.2x faster than real time
const FIRST_AUDIO_MS = 380;
const QUEUE_MS = 14;
const BUSY_WINDOW_MS = 60_000;
const BUSY_REJECTS = 2;

export interface MockOptions {
  auth?: boolean;
  busy?: boolean;
  /** Start with the model missing, so the warming screen shows (a POST /api/assets/pull then runs the download). */
  warm?: boolean;
  now?: () => number;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const apiError = (status: number, type: string, code: string, message: string, param: string | null = null, headers: Record<string, string> = {}) =>
  json({ error: { message, type, param, code } }, status, headers);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const sse = (payload: unknown) => new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);

/** The mock app. Mirrors the real server's shapes; the audio is synthetic. */
export function createMockApp({ auth = false, busy = false, warm = false, now = Date.now }: MockOptions = {}) {
  let pullStartedAt: number | null = warm ? null : -Infinity;
  let busyWindowStart = 0;
  let busyCount = 0;

  function assets(): AssetsView {
    if (pullStartedAt === null) return { ready: false, bytesDone: 0, bytesTotal: MODEL_BYTES, bytesPerSec: 0, etaSec: null, state: "missing" };
    const done = Math.min(MODEL_BYTES, Math.max(0, ((now() - pullStartedAt) / 1000) * DOWNLOAD_BPS));
    if (done >= MODEL_BYTES) return { ready: true, bytesDone: MODEL_BYTES, bytesTotal: MODEL_BYTES, bytesPerSec: 0, etaSec: null, state: "ready" };
    return { ready: false, bytesDone: Math.round(done), bytesTotal: MODEL_BYTES, bytesPerSec: DOWNLOAD_BPS, etaSec: Math.ceil((MODEL_BYTES - done) / DOWNLOAD_BPS), state: "downloading" };
  }

  function engine(): EngineView {
    const loaded = pullStartedAt !== null && assets().ready;
    const sinceReady = loaded ? now() - (pullStartedAt as number) - (MODEL_BYTES / DOWNLOAD_BPS) * 1000 : 0;
    if (!loaded) return { state: "idle", workers: 0, warm: 0, queued: 0, active: 0 };
    return sinceReady < ENGINE_LOAD_MS
      ? { state: "loading", workers: 1, warm: 0, queued: 0, active: 0 }
      : { state: "ready", workers: 1, warm: 1, queued: 0, active: 0 };
  }

  const ready = () => assets().ready && engine().state === "ready";

  async function speech(req: Request): Promise<Response> {
    if (auth && req.headers.get("authorization") !== "Bearer test") return apiError(401, "invalid_request_error", "invalid_api_key", "Incorrect API key provided.");
    const parsed = SpeechRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const param = issue?.path[0] !== undefined ? String(issue.path[0]) : null;
      return apiError(400, "invalid_request_error", "invalid_request_error", issue?.message ?? "Invalid request.", param);
    }
    if (!ready()) return apiError(503, "server_error", "model_not_ready", "The voice engine is not ready yet. Check /api/ready.", null, { "Retry-After": "5" });
    if (busy) {
      if (now() - busyWindowStart > BUSY_WINDOW_MS) [busyWindowStart, busyCount] = [now(), 0];
      if (busyCount++ < BUSY_REJECTS) return apiError(429, "server_error", "server_busy", "The synthesis queue is full. Retry shortly.", null, { "Retry-After": "2" });
    }
    const { input, voice, speed = 1, seed = 1, response_format: format = "wav", stream_format: streamFormat } = parsed.data;
    const rate = format === "pcm" ? PCM_RATE : WAV_RATE;
    const common = {
      "Cache-Control": "no-store, no-transform",
      "X-TTS-Engine": "supertonic-3",
      "X-AI-Generated": "true",
      "X-Request-Id": crypto.randomUUID(),
      "X-Queue-Ms": String(QUEUE_MS),
      "X-Audio-Sample-Rate": String(streamFormat === "sse" ? PCM_RATE : rate),
    };

    if (streamFormat !== "sse") {
      const pcm = toS16(synthesize(input, voice, speed, rate, seed));
      await sleep(FIRST_AUDIO_MS);
      const data = format === "pcm" ? pcm : wavFile(pcm, rate);
      return new Response(data as BodyInit, { headers: { ...common, "Content-Type": format === "pcm" ? "audio/pcm" : "audio/wav" } });
    }

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let startMs = 0;
        let charStart = 0;
        let searchFrom = 0;
        try {
          await sleep(FIRST_AUDIO_MS);
          const sentences = splitSentences(input);
          for (const [index, sentence] of sentences.entries()) {
            // Contiguous spans over the input, like the real server: each ends after its sentence, the last at the end.
            const found = input.indexOf(sentence, searchFrom);
            searchFrom = found < 0 ? searchFrom : found + sentence.length;
            const charEnd = index === sentences.length - 1 ? input.length : searchFrom;
            const pcm = toS16(synthesize(sentence, voice, speed, PCM_RATE, seed + index));
            const durationMs = Math.round((pcm.length / 2 / PCM_RATE) * 1000);
            controller.enqueue(sse({ type: "nguomong.chunk", index, text: sentence, start_ms: startMs, duration_ms: durationMs, char_start: charStart, char_end: charEnd }));
            charStart = charEnd;
            startMs += durationMs;
            const slice = SLICE_SEC * PCM_RATE * 2;
            for (let at = 0; at < pcm.length; at += slice) {
              controller.enqueue(sse({ type: "speech.audio.delta", audio: b64(pcm.subarray(at, at + slice)) }));
              await sleep((SLICE_SEC * 1000) / GEN_SPEED);
            }
          }
          const chars = input.length;
          controller.enqueue(sse({ type: "speech.audio.done", usage: { input_tokens: chars, output_tokens: 0, total_tokens: chars } }));
          controller.close();
        } catch {
          // Client went away mid-stream (Stop pressed): nothing left to write.
        }
      },
    });
    return new Response(stream, { headers: { ...common, "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } });
  }

  /** `data: <assets>` on every change, ending once ready (like the real /api/assets/events). */
  function assetEvents(): Response {
    let timer: ReturnType<typeof setInterval>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const tick = () => {
          const a = assets();
          controller.enqueue(sse(a));
          if (a.ready) {
            clearInterval(timer);
            controller.close();
          }
        };
        tick();
        timer = setInterval(tick, 500);
      },
      cancel: () => clearInterval(timer),
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform" } });
  }

  return new Elysia({ serve: { routes: WEB_ROUTES } })
    .get("/api/meta", (): Meta => ({
      version: "mock",
      engine: "supertonic-3",
      voices: VOICES.map((id) => ({ id, gender: id.startsWith("F") ? "female" : "male" })),
      langs: [...LANGS],
      defaults: { voice: "F1", lang: "id", steps: 8, speed: 1, format: "wav" },
      limits: { maxInput: MAX_INPUT_CHARS, steps: [...STEPS_LIMITS], speed: [...SPEED_LIMITS] },
      aliases: { alloy: "F1", nova: "F2", onyx: "M1" },
      auth: { required: auth, google: false, signupDisabled: false },
    }))
    .get("/api/ready", () => json({ ready: ready(), assets: assets(), engine: engine() }, ready() ? 200 : 503))
    .get("/api/assets/events", () => assetEvents())
    .post("/api/assets/pull", () => {
      pullStartedAt ??= now();
      return json({ started: true }, 202);
    })
    .post("/v1/audio/speech", ({ request }) => speech(request));
}

if (import.meta.main) {
  const port = Number(process.env.MOCK_PORT ?? 3100);
  const options = { auth: process.env.MOCK_AUTH === "1", busy: process.env.MOCK_BUSY === "1", warm: process.env.MOCK_WARM === "1" };
  const app = createMockApp(options).listen(port);
  console.log(`mock nguomong on http://localhost:${app.server?.port ?? port}/playground  (auth=${options.auth} busy=${options.busy} warm=${options.warm})`);
}
