# Phase 1 — module contracts

Parallel W1 tasks build against these signatures, so P1-07 can wire them without rework. Modules
take plain parameters (dependency injection). Only `src/server/config` reads env/flags, and nothing
else imports config directly; P1-07 / `main.ts` pass values in.

## P1-01 runtime — `src/server/tts/runtime/index.ts`

```ts
/** Ensure the ONNX Runtime native lib is loadable, then return the onnxruntime-node module. */
export function loadOrt(opts: { runtimeDir?: string }): Promise<typeof import("onnxruntime-node")>;
```

- When running from source (`bun run`), `runtimeDir` may be undefined: use the npm package's own bundled lib.
- When compiled, the lib is looked up in `runtimeDir`.

## P1-02 assets — `src/server/assets/index.ts`

```ts
export interface AssetFile { path: string; releaseName: string; sha256: string; size: number }
export interface AssetManifest { id: string; releaseTag: string; files: AssetFile[] }
export type AssetState = "ready" | "missing" | "corrupt" | "downloading";
export interface AssetStatus { ready: boolean; files: { path: string; state: AssetState; bytesDone: number; size: number }[] }
export interface AssetProgress { path: string; bytesDone: number; size: number; bytesPerSec: number }

export class AssetManager {
  constructor(opts: { dir: string; manifest: AssetManifest; baseUrls: string[]; fetchImpl?: typeof fetch; concurrency?: number });
  check(): Promise<AssetStatus>;                         // size check + cached sha256 (.verified.json)
  pull(onProgress?: (p: AssetProgress) => void, signal?: AbortSignal): Promise<AssetStatus>; // resume, verify, atomic rename, fallback baseUrls in order
  importFrom(srcDir: string): Promise<AssetStatus>;      // accepts the upstream layout (onnx/, voice_styles/) or flat release names
  verify(): Promise<AssetStatus>;                        // full rehash
  modelDir(): string;                                    // `${dir}/model`: contains onnx/ and voice_styles/
}
```

- The manifest JSON is `assets/manifest.supertonic3-v1.json`, imported statically so it is embedded in the binary.
- Download URL = `${baseUrl}/${releaseName}`. Default base URL: `https://github.com/makurosolusi/nguomong/releases/download/assets-supertonic3-v1`.
- The ONNX Runtime lib for compiled binaries is a separate concern, handled in Phase 3 (P3-01). In Phase 1 the lib comes from the npm package.

## P1-04 engine — `src/server/tts/engine/index.ts`

```ts
export type VoiceId = "F1"|"F2"|"F3"|"F4"|"F5"|"M1"|"M2"|"M3"|"M4"|"M5";
export interface SynthRequest { text: string; voice: VoiceId; lang: string; steps: number; speed: number; seed?: number }
export interface EngineOptions { modelDir: string; workers: number; threads: number; queueMax: number; timeoutMs: number }

export class TtsEngine {
  static create(opts: EngineOptions): Promise<TtsEngine>;       // spawns Workers, loads model, warm-up
  readonly sampleRate: number;                                    // 44100
  synth(req: SynthRequest, signal?: AbortSignal): Promise<Float32Array>; // one chunk; throws QueueFullError | TimeoutError | AbortError
  stats(): { workers: number; warm: number; queued: number; active: number };
  close(): Promise<void>;                                         // drain then terminate
}
export class QueueFullError extends Error {}
export class EngineTimeoutError extends Error {}
export const VOICES: readonly VoiceId[];
export const LANGS: readonly string[];  // from the upstream AVAILABLE_LANGS list
```

## P1-05 text — `src/server/tts/text/index.ts`

```ts
export type NormalizeLevel = "none" | "basic" | "full";
export function cleanText(input: string): string;                   // strip markdown/emoji/URLs/code, collapse ws
export function normalize(text: string, lang: string, level: NormalizeLevel): string; // id + en rule tables; other langs pass through basic
export interface Chunk { text: string; pauseAfterMs: number }          // pause by trailing punctuation
export function chunkForLatency(text: string, opts?: { firstMaxChars?: number; maxChars?: number }): Chunk[];
export function prepare(input: string, lang: string, level: NormalizeLevel): Chunk[]; // clean → normalize → chunk
```

## P1-06 audio — `src/server/tts/audio/index.ts`

```ts
export function floatToS16le(pcm: Float32Array): Uint8Array;
export function wavHeader(sampleRate: number, channels: 1, dataBytes: number | "stream"): Uint8Array; // "stream" → 0xFFFFFFFF sizes
export function resample(pcm: Float32Array, fromRate: number, toRate: number): Float32Array;
export function silence(ms: number, sampleRate: number): Float32Array;
/** Joins chunks as they arrive: crossfades the tail of the previous chunk with the head of the next. */
export class ChunkJoiner {
  constructor(opts: { sampleRate: number; crossfadeMs?: number });
  push(pcm: Float32Array, pauseAfterMs: number): Float32Array;  // returns samples safe to emit now
  end(): Float32Array;                                           // flush the remainder
}
export type AudioFormat = "wav" | "pcm";
export interface Encoder { contentType: string; header(): Uint8Array; encode(pcm: Float32Array): Uint8Array }
export function createEncoder(format: AudioFormat, inRate: number): Encoder; // pcm → 24 kHz s16le (OpenAI), wav → 44.1 kHz streaming header
```

## P1-03 config/CLI — `src/server/config/index.ts`, `src/server/cli/index.ts`

```ts
export interface AppConfig { port: number; host: string; dataDir: string; assetsDir: string; modelBaseUrls: string[];
  assetsAutoDownload: boolean; ttsWorkers: number; ttsThreads: number; ttsDefaultSteps: number; ttsQueueMax: number;
  ttsRequestTimeoutMs: number; ttsApiKeys: string[]; defaultTtsLang: string; ttsVoiceAliases: Record<string, string>;
  logLevel: "trace"|"debug"|"info"|"warn"|"error"|"silent"; logFormat: "pretty"|"json"; baseUrl?: string; trustProxy: boolean }
export function loadConfig(argv: string[], env: Record<string, string | undefined>): { config: AppConfig; sources: Record<keyof AppConfig, "flag"|"env"|"default"> };
export class ConfigError extends Error { exitCode: 78 }
```

- The CLI dispatches to command handlers, registered in `src/server/cli/commands/*.ts`. `serve` calls `startServer(config)`, which is exported from `src/server/main.ts` (P1-07/P1-08 own it).

## P1-07/P1-08 ↔ P1-09: HTTP contract used by the playground

All JSON. These shapes are fixed for Phase 1.

```ts
// GET /api/meta
{ version: string; engine: "supertonic-3";
  voices: { id: VoiceId; gender: "female" | "male" }[];
  langs: string[];
  defaults: { voice: VoiceId; lang: string; steps: number; speed: number; format: "wav" | "pcm" };
  limits: { maxInput: 4096; steps: [1, 16]; speed: [0.5, 2] };
  aliases: Record<string, VoiceId>;
  auth: { required: boolean } }        // false when no TTS_API_KEYS and the request comes from loopback

// GET /api/ready  (200 when ready, 503 otherwise, same body)
{ ready: boolean;
  assets: { ready: boolean; bytesDone: number; bytesTotal: number; bytesPerSec: number; etaSec: number | null;
            state: "ready" | "downloading" | "missing" | "error"; error?: string };
  engine: { state: "idle" | "loading" | "ready" | "error"; workers: number; warm: number; queued: number; active: number } }

// GET /api/assets/events  → text/event-stream; each event `data: <the /api/ready "assets" object>`; ends when ready.
// POST /api/assets/pull   → 202; starts a download if none is running (loopback or API key).
```

`POST /v1/audio/speech` follows SPEC §5.1. Extensions used by the playground:
- Response headers: `X-Request-Id`, `X-Queue-Ms` (sent once the first chunk starts), `X-Audio-Sample-Rate`.
- With `stream_format: "sse"`, the server emits OpenAI's `speech.audio.delta` (`{type, audio: base64}`) and `speech.audio.done` (`{type, usage: {input_tokens: chars, output_tokens: 0, total_tokens}}`). Before each chunk's deltas it also emits the extension event `{type: "nguomong.chunk", index, text, start_ms, duration_ms}`, which OpenAI clients ignore. The playground uses it for sentence highlighting.
- Errors: `{error: {message, type, param, code}}`. Codes: `invalid_request_error` (400), `invalid_api_key` (401), `rate_limit_exceeded` / `server_busy` (429 + `Retry-After`), `model_not_ready` (503).

## Contract changes (engine/CLI follow-ups)

- `TtsEngine.synth(req, signal?, onStart?)` (and `SpeechEngine.synth`): optional `onStart` fires when the job leaves the queue for a worker. `SpeechPipeline.start` now also returns `queueMs`, and `X-Queue-Ms` is that exact value (0 for engines that never call `onStart`); the moving-average estimate is removed.
- `Encoder.flush(): Uint8Array`: pcm drains the resampler tail, wav returns empty. The pipeline calls it at stream end, so the final piece may carry extra bytes.
- `tts say --steps <n>` (1..16, default `TTS_DEFAULT_STEPS`); the global `--tts-steps` keeps setting the default.
- Chunk-event offsets: `nguomong.chunk` SSE events carry `char_start` and `char_end`, offsets into the ORIGINAL request `input` (UTF-16 code units, end exclusive). Spans are contiguous (first starts at 0, each starts where the previous ended, last ends at `input.length`), so they cover the input in order without overlap; edge whitespace belongs to a span, clients should trim. Mapping is sentence-granular: sentence edges are exact, a cut inside a sentence is interpolated and snapped to whitespace (see `src/server/tts/service/offsets.ts`). Clients use the offsets when present and keep word alignment as fallback.
- Client cancel: a client that disconnects is not an error. The server logs one `info` line `request cancelled` (`requestId`, `chunks` done, `ms`; mid-stream it also carries `status: 499`) and the pre-first-chunk access-log line records status 499. In-flight engine work is cancelled between denoising steps (worker `cancel` message, `cancelled` reply).
