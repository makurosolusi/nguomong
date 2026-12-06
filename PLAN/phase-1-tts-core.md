# Phase 1 — TTS core

Goal: a usable TTS server with no user accounts. Assets are fetched automatically, the API is
OpenAI-compatible and streams, there is a playground, and it is tuned for weak CPUs. Spec: `SPEC.md` §2–§6, §8 Phase 1.

Reuse: `spike/onnx-bun/synth.ts` (a port of upstream `nodejs/helper.js`) is the reference for P1-04.
Port it, clean it up and test it. Do not import it from production code.

## Tasks

| Id | Task | Owns (files) | Tests | Wave |
|---|---|---|---|---|
| P1-01 | **Runtime loader gate.** Load the ONNX Runtime shared lib from `ASSETS_DIR/runtime` before importing `onnxruntime-node`: (a) preload by absolute path, (b) fallback re-exec with the lib-path env var + loop guard. Prove it in a `bun build --compile` binary run from an empty dir, on macOS arm64 and on Linux x64 (Docker) | `src/server/tts/runtime/*` | Compiled-binary smoke script: `OK samples > 0` | W0 |
| P1-02 | **Asset manager:** manifest types, startup check (size + cached sha256), downloader (`.part`, HTTP Range resume, 3 parallel, backoff 1/4/16 s, atomic rename, re-fetch on bad hash), progress events, `import <dir>` | `src/server/assets/*` | Local HTTP fixture server: resume after a kill, bad hash → refetch, missing → 503 state, import verifies | W1 |
| P1-03 | **Minimal config + CLI.** A zod config schema as the single source (key, env, flag, type, default, secret, description), including `PORT`, `HOST`, `DATA_DIR`, `ASSETS_*`, `MODEL_BASE_URL`, `TTS_*`, `LOG_*`, `DEFAULT_TTS_LANG`. Commands: `serve`, `assets status\|pull\|import\|verify`, `tts say`, `-h`, `-v`, `--json`. Built so Phase 2 extends it, not rewrites it | `src/server/config/*`, `src/server/cli/*` | Precedence flag > env > default; invalid value → exit 78 with source; `--json` output parses | W1 |
| P1-04 | **Engine:** worker script (load model once, warm-up, synth chunk → transferable `Float32Array`), pool (`TTS_WORKERS`), FIFO queue (`TTS_QUEUE_MAX`, timeout, cancel on disconnect), optional seed | `src/server/tts/engine/*` | Worker message contract; queue full → reject; cancel stops later chunks; duration within ±2% of spike for a fixed text | W1 |
| P1-05 | **Text pipeline:** clean (markdown/emoji/URL), normalizers `id` + `en` (numbers, `Rp`, dates, times, %, ordinals, abbreviations), latency chunker (short first chunk, ~300-char packing after) | `src/server/tts/text/*` | Table tests: `Rp 15.000`, `17 Agustus 1945`, `pk. 08.30`, `3,5%`, `dr.`; chunker keeps decimals and abbreviations intact | W1 |
| P1-06 | **Audio:** float → s16le, streaming WAV header (`0xFFFFFFFF`), 44.1 → 24 kHz resampler for `pcm`, 10 ms crossfade, punctuation pauses | `src/server/tts/audio/*` | Header bytes; resampled length and frequency (sine in → peak bin out); no clicks at joins (max sample delta) | W1 |
| P1-07 | **OpenAI API:** `POST /v1/audio/speech` (validation, voice alias map, `stream_format` `audio`/`sse`, OpenAI error shape, Bearer keys from `TTS_API_KEYS` with a constant-time compare, loopback-only when no key is set), `GET /v1/models`, `GET /v1/audio/voices`, headers (`no-store`, `X-Accel-Buffering: no`, `X-AI-Generated`), rate limit per key and IP | `src/server/routes/v1/*`, `src/shared/tts.schema.ts` | Error shape per invalid field; 401/429/503; streaming yields its first bytes before the full synth ends; the OpenAI JS SDK works against a test server | W2 |
| P1-08 | **Ops:** `/api/health`, `/api/ready` (assets, workers warm, queue depth), structured logs with request id (no input text at `info`, Rule 12), graceful shutdown that drains the queue | `src/server/app.ts`, `src/server/routes/ops.route.ts`, `src/server/logger/*` | Ready flips when assets arrive; SIGTERM finishes the in-flight request | W2 |
| P1-09 | **Playground** `/playground`: inputs per SPEC §6, streaming PCM playback via Web Audio, metrics (TTFA, total, RTF, queue wait), curl/Python/JS snippets, licence notice, i18n en + id | `src/client/features/playground/*`, `src/client/i18n/*` | Component tests for form validation and snippet generation; manual check in the browser | W3 |
| P1-10 | **Latency and capacity tuning:** measure TTFA/RTF/RSS; tune the first-chunk size, threads and steps; measure a 1 GB box (Docker `--memory=1g --cpus=2`); run a Cloudflare Tunnel test with 4096 chars | `bench/*` | Bench script prints the SPEC §8 numbers; the result table goes into the README | W3 |
| P1-11 | **Docs:** README (quick start, OpenAI SDK example, config table, assets/offline, Cloudflare notes, licence), `CHANGELOG.md` `0.1.0`, `docs/` embedded | `README.md`, `CHANGELOG.md`, `docs/*` | Every command in the README runs | W4 |

**Waves:** W0 gates everything (if P1-01 fails twice → stop, decide on the Rust `ort` sidecar).
W1 runs P1-02 ∥ P1-03 ∥ P1-04 ∥ P1-05 ∥ P1-06. W2 runs P1-07 ∥ P1-08. W3 runs P1-09 ∥ P1-10. W4 runs P1-11, then an independent review of the whole phase.

## Phase 1b — compressed formats

| Id | Task | Notes |
|---|---|---|
| P1b-01 | Pick a WASM `opus` (Ogg) and `mp3` encoder | Check licence (avoid LGPL static bundling issues), size and CPU cost per second of audio. Report before installing (Rule 10) |
| P1b-02 | Streaming encode for `opus` and `mp3` in `response_format`; playground support | Tests: decodable output, streaming first bytes |

## Exit (owner acceptance)

- All SPEC §8 Phase 1 boxes ticked, with numbers.
- The owner runs the playground and the OpenAI SDK snippet and approves the voice quality.
