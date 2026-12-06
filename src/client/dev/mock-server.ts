/**
 * Dev-only mock of the nguomong HTTP contract so the playground can be built and QA'd without the engine.
 *   bun src/client/dev/mock-server.ts
 * Flags (env): MOCK_PORT=3100, MOCK_AUTH=1 (needs Bearer "test"), MOCK_WARM=1 (simulate model download),
 *              MOCK_BUSY=1 (first two requests of each minute answer 429).
 * Nothing here is imported by the production entry points.
 */
import { Elysia } from "elysia";
import { WEB_ROUTES } from "../../server/web";
import { splitSentences, synthesize, toS16, wavFile } from "./mock-audio";

const PORT = Number(process.env.MOCK_PORT ?? 3100);
const AUTH = process.env.MOCK_AUTH === "1";
const BUSY = process.env.MOCK_BUSY === "1";
const PCM_RATE = 24000;
const WAV_RATE = 44100;
const MB = 1_048_576;
const DOWNLOAD_BPS = 18 * MB;
const SLICE_SEC = 0.25;
const GEN_SPEED = 3.2; // generate 3.2x faster than real time
const FIRST_AUDIO_MS = 380;

const FILES = [
  { path: "onnx/duration_predictor.onnx", size: 38 * MB },
  { path: "onnx/vector_estimator.onnx", size: 210 * MB },
  { path: "onnx/vocoder.onnx", size: 96 * MB },
  { path: "voice_styles/F1.json", size: 3 * MB },
  { path: "tts.json", size: 1 * MB },
];

let pullStartedAt: number | null = process.env.MOCK_WARM === "1" ? Date.now() : -Infinity;

function assetStatus() {
  const elapsed = pullStartedAt === null ? 0 : (Date.now() - pullStartedAt) / 1000;
  let budget = elapsed * DOWNLOAD_BPS;
  const files = FILES.map((f) => {
    const done = Math.min(f.size, Math.max(0, budget));
    budget -= f.size;
    const state = pullStartedAt === null ? "missing" : done >= f.size ? "ready" : done > 0 ? "downloading" : "missing";
    return { path: f.path, size: f.size, bytesDone: Math.round(done), state };
  });
  return { ready: files.every((f) => f.state === "ready"), assets: { ready: files.every((f) => f.state === "ready"), files } };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const apiError = (status: number, code: string, message: string, headers: Record<string, string> = {}) =>
  json({ error: { message, type: "invalid_request_error", param: null, code } }, status, headers);

let busyWindowStart = 0;
let busyCount = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function speech(req: Request): Promise<Response> {
  if (AUTH && req.headers.get("authorization") !== "Bearer test") return apiError(401, "invalid_api_key", "Incorrect API key provided.");
  if (!assetStatus().ready) return apiError(503, "model_not_ready", "The voice model is still downloading.");
  if (BUSY) {
    if (Date.now() - busyWindowStart > 60_000) [busyWindowStart, busyCount] = [Date.now(), 0];
    if (busyCount++ < 2) return apiError(429, "queue_full", "Queue is full.", { "Retry-After": "2" });
  }
  const body = (await req.json()) as Record<string, unknown>;
  const input = typeof body.input === "string" ? body.input : "";
  if (!input.trim() || input.length > 4096) return apiError(400, "invalid_input", "`input` must be 1 to 4096 characters.");
  const voice = typeof body.voice === "string" ? body.voice : "F1";
  const speed = typeof body.speed === "number" ? body.speed : 1;
  const seed = typeof body.seed === "number" ? body.seed : 1;
  const common = { "Cache-Control": "no-store", "X-TTS-Engine": "supertonic-3", "X-AI-Generated": "true", "X-Queue-Wait-Ms": "14" };

  if (body.stream_format !== "sse") {
    const rate = body.response_format === "pcm" ? PCM_RATE : WAV_RATE;
    const pcm = toS16(synthesize(input, voice, speed, rate, seed));
    await sleep(FIRST_AUDIO_MS);
    const data = body.response_format === "pcm" ? pcm : wavFile(pcm, rate);
    return new Response(data as BodyInit, { headers: { ...common, "Content-Type": body.response_format === "pcm" ? "audio/pcm" : "audio/wav" } });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      let cursor = 0;
      try {
        await sleep(FIRST_AUDIO_MS);
        for (const [index, sentence] of splitSentences(input).entries()) {
          const start = input.indexOf(sentence, cursor);
          cursor = start + sentence.length;
          send("nguomong.chunk", { index, text: sentence, start, end: cursor });
          const pcm = toS16(synthesize(sentence, voice, speed, PCM_RATE, seed + index));
          const slice = SLICE_SEC * PCM_RATE * 2;
          for (let at = 0; at < pcm.length; at += slice) {
            send("speech.audio.delta", { type: "speech.audio.delta", audio: b64(pcm.subarray(at, at + slice)) });
            await sleep((SLICE_SEC * 1000) / GEN_SPEED);
          }
        }
        send("speech.audio.done", { type: "speech.audio.done" });
        controller.close();
      } catch {
        // Client went away mid-stream (Stop pressed): nothing left to write.
      }
    },
  });
  return new Response(stream, { headers: { ...common, "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } });
}

function assetEvents(): Response {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setInterval(() => {
        const status = assetStatus();
        controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify(status)}\n\n`));
        for (const f of status.assets.files.filter((x) => x.state === "downloading")) {
          const p = { path: f.path, bytesDone: f.bytesDone, size: f.size, bytesPerSec: DOWNLOAD_BPS };
          controller.enqueue(encoder.encode(`event: progress\ndata: ${JSON.stringify(p)}\n\n`));
        }
      }, 500);
    },
    cancel: () => clearInterval(timer),
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}

const app = new Elysia({ serve: { routes: WEB_ROUTES } })
  .get("/api/meta", () => ({
    name: "nguomong-mock",
    version: "mock",
    auth: { required: AUTH },
    langs: ["id", "en", "ko", "es", "pt", "fr"],
    limits: { maxInputChars: 4096 },
  }))
  .get("/api/ready", () => {
    const s = assetStatus();
    return json(s, s.ready ? 200 : 503);
  })
  .get("/api/assets/events", () => assetEvents())
  .post("/api/assets/pull", () => {
    pullStartedAt = Date.now();
    return json({ started: true }, 202);
  })
  .post("/v1/audio/speech", ({ request }) => speech(request))
  .listen(PORT);

console.log(`mock nguomong on http://localhost:${app.server?.port ?? PORT}/playground  (auth=${AUTH} busy=${BUSY} warm=${process.env.MOCK_WARM === "1"})`);
