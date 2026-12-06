# nguomong — TTS API Spec (phased)

Status: draft, 2026-12-06. Supersedes the TTS paragraph at the end of `prompt.md` and amends the
starter spec in `prompt.md` where noted. `prompt.md` stays the reference for the starter stack.

## 0. Goal

A self-hosted text-to-speech server built on **Supertonic 3**. It has:
- an **OpenAI-compatible API** (`POST /v1/audio/speech`), so existing OpenAI SDKs and clients work by changing `base_url`;
- a **browser playground**;
- tuning for **low-resource CPU machines**, through streaming, chunking, a resident model and a bounded queue;
- safe operation **behind Cloudflare** (proxy or Tunnel).

### Decisions already made (do not reopen without new evidence)

| Topic | Decision | Evidence |
|---|---|---|
| Engine | Supertonic 3 (ONNX, ~99M params, 44.1 kHz, 31 langs incl. `id`), OpenRAIL-M | Owner listening test 2026-12-06: Bun output clearer than tts-go |
| Runtime | In-process in Bun via `onnxruntime-node` (pinned 1.31.1). No Go/Rust sidecar | `spike/onnx-bun/README.md`: RTF 0.26–0.36 vs tts-go 0.34–0.47 |
| Threading | Inference runs in a Bun `Worker`, never on the main thread | Main thread: timer gaps 283–359 ms; Worker: max 12 ms |
| Defaults | `intraOpNumThreads=2`, `steps=8` | 2 threads fastest on M1; 4 steps clips (peak 1.46) |
| Upstream | Archived 2026-09-09. We own maintenance; assets are mirrored by us | GitHub supertone-oss-archive/supertonic |
| Not used | tts-go (baseline only), OmniVoice (owner's STT work, out of scope) | Owner decision |

## 1. Phases

| Phase | Scope | Done when |
|---|---|---|
| **1. TTS core** | Asset manager, inference worker, text pipeline, OpenAI API, streaming, playground, minimal config + CLI | §8 Phase 1 criteria pass |
| **2. Starter** | `prompt.md` §1–§6 (config system, claim flow, auth, roles, admin/dev pages, i18n) plus per-user API keys and usage | `prompt.md` §11 criteria pass (amended by §7 below) |
| **3. Shipping** | Cross-compile, Docker, systemd, reverse-proxy examples, CI release | Binaries for all §7 targets download their assets and pass `doctor` |

Phase 1 is a usable product on its own: a single API key from config and no user accounts.

## 2. Asset manager (binary + downloaded assets)

The compiled binary cannot hold the model (~383 MB). It also cannot load the ONNX Runtime shared
library from inside itself (spike: `Library not loaded: @rpath/libonnxruntime.1.dylib`). The app
therefore **checks its required files at startup and fetches the missing ones**.

### 2.1 Required assets

An **embedded manifest** (`src/server/assets/manifest.ts`, generated at build time) lists every required asset per platform:

```ts
{ id: "model/onnx/vector_estimator.onnx", url: "<MODEL_BASE_URL>/onnx/vector_estimator.onnx", sha256: "…", size: 256534781 }
```

| Group | Files | Source |
|---|---|---|
| runtime | `libonnxruntime.1.dylib` / `.so.1` / `onnxruntime.dll` for the platform | Official onnxruntime GitHub release matching the pinned `onnxruntime-node` |
| model | 4 × `.onnx`, `tts.json`, `unicode_indexer.json` | `MODEL_BASE_URL` |
| voices | `voice_styles/{F1..F5,M1..M5}.json` | `MODEL_BASE_URL` |

- `MODEL_BASE_URL` defaults to the **GitHub Release of this repo** (public): a dedicated tag `assets-supertonic3-v1`, separate from app releases, so URLs never change and the 383 MB is never re-uploaded. Release assets are flat files, and the manifest maps each one to its path (`onnx__vector_estimator.onnx` → `model/onnx/vector_estimator.onnx`). The release also carries `LICENSE` (OpenRAIL-M) and the use restrictions, as redistribution requires.
- Fallback URL: a Hugging Face mirror under the owner's account (free). The upstream `Supertone/supertonic-3` repo is the last fallback. All values live in config (Rule 15). Never put model files in git or LFS (100 MB file limit, 1 GB/month LFS quota).
- The ONNX Runtime library is downloaded straight from the official microsoft/onnxruntime GitHub release; it is not mirrored.
- Checksums come from the verified local copy (`~/.wibu/tts/model`). A build script (`scripts/assets-stage.ts`) writes them into the manifest. The build fails if any file is unreachable or has the wrong hash.

### 2.2 Behaviour

1. **Startup check.** For each asset, check that it exists in `ASSETS_DIR` (default `$DATA_DIR/assets`) with the expected size. Run a full sha256 check the first time an asset is seen, and record the result in `assets/.verified.json` keyed by path, size and mtime.
2. **Missing assets never block the server.** HTTP still starts so that the wizard, `/api/health` and the playground notice are reachable. TTS endpoints return `503 {"error":{"code":"model_not_ready"}}` until all assets are ready. `/api/ready` reports which assets are pending.
3. **Download.**
   - Write to `<file>.part`, resume with HTTP `Range`, then verify sha256 and atomically `rename` into place.
   - Download up to 3 files in parallel. Retry with backoff (1, 4, 16 s, 3 attempts), then report failure with the URL, HTTP status and file id (Rule 11).
   - A corrupt file (hash mismatch) is deleted and downloaded again once.
4. **Triggers.**
   - **Wizard** (Phase 2) has a "Download voice engine" step. It shows a progress bar per group (bytes, speed, ETA via SSE), a Retry button, and an "I'll provide files manually" option that shows the exact paths.
   - **Phase 1 / headless:** `serve` starts the download automatically in the background unless `--no-auto-download` / `ASSETS_AUTO_DOWNLOAD=false` is set. Progress goes to the log.
   - **CLI:**
     - `app assets status` shows each file as present, missing or corrupt. It supports `--json`.
     - `app assets pull` downloads in the foreground with a progress bar and exit code 69 on network failure.
     - `app assets import <dir>` copies files from a folder after verifying hashes. This covers offline installs, e.g. `app assets import ~/.wibu/tts/model`.
     - `app assets verify` rehashes everything.
5. **Loading the runtime library.** Before the first `import("onnxruntime-node")`, preload the library by absolute path (`process.dlopen` / `bun:ffi dlopen`), so that the addon's `@rpath` / `DT_NEEDED` resolves to the already-loaded image. Fallback: re-exec self once with `DYLD_FALLBACK_LIBRARY_PATH` / `LD_LIBRARY_PATH` / `PATH` set to the runtime dir, guarded by an env marker so it cannot loop. **Verify both on macOS and Linux in the first Phase 1 task.**
6. `doctor` reports asset status, the runtime library load and a 1-word test synthesis.

## 3. Inference engine

- **Worker pool:** `TTS_WORKERS` (default 1) Bun Workers. Each loads the model once at startup, after assets are ready, and runs one warm-up synthesis. RSS is ~600 MB per worker, so size the pool to RAM.
- **Queue:** FIFO, max length `TTS_QUEUE_MAX` (default 16). When full, respond `429` with `Retry-After`. Each request has a timeout, `TTS_REQUEST_TIMEOUT_MS` (default 120000). A client disconnect cancels the request's remaining chunks.
- **Per request:** voice, lang, speed and steps are validated at the API boundary.
- **Messages:** the worker receives `{text, voice, lang, steps, speed}` and returns `Float32Array` PCM as a transferable. There is no shared mutable state.
- **Noise seed:** optional `seed` (extension field) for reproducible output. Default random, matching upstream.
- **Voice styles:** all 10 are loaded into memory at worker start (~3 MB).

## 4. Text pipeline

1. **Clean:** strip markdown, emoji, URLs and code fences; collapse whitespace.
2. **Normalize (`id` and `en`):** numbers, ordinals, decimals, currency (`Rp`), dates, times, percentages and common abbreviations become words. Rules are table-driven per language in `src/server/tts/normalize.<lang>.ts`. `level`: `none | basic | full` (default `full`).
3. **Chunk for latency.**
   - The **first chunk is short:** split at the first sentence end, or at the first comma after ≥ 4 words, capped at ~60 chars. This keeps time-to-first-audio low.
   - Later chunks pack whole sentences up to ~300 chars (upstream default) for throughput.
   - The sentence splitter handles `id`/`en` abbreviations (`dr.`, `bpk.`, `Mr.`, `e.g.` …) and decimals.
4. **Pipeline:** chunk *n+1* is synthesized while chunk *n* streams. Join chunks with a short crossfade (~10 ms) and a pause based on punctuation (sentence ~120 ms, comma ~60 ms) to avoid clicks.

## 5. HTTP API (OpenAI-compatible)

### 5.1 `POST /v1/audio/speech`

| Field | OpenAI | Ours |
|---|---|---|
| `model` | required | `supertonic-3`. Aliases `tts-1` and `tts-1-hd` (steps 8 / 12) for drop-in use |
| `input` | ≤ 4096 chars | Same limit. Empty or too long → 400 |
| `voice` | `alloy`… | `F1..F5`, `M1..M5`. OpenAI names map to ours through a config table (`alloy→F1`, `echo→M1`, …) |
| `response_format` | mp3, opus, aac, flac, wav, pcm | `wav`, `pcm` (Phase 1), `opus` (Ogg Opus, `audio/ogg`, 24 kHz, 32 kbps) and `mp3` (`audio/mpeg`, 24 kHz, 64 kbps CBR) (Phase 1b, WASM encoders, D15). Others → 400 `unsupported_format` |
| `speed` | 0.25–4.0 | 0.5–2.0, the model's useful range. Outside → 400 |
| `stream_format` | `audio` \| `sse` | Both. `sse` emits `speech.audio.delta` (base64) and `speech.audio.done`, like OpenAI |
| extensions | — | `lang` (default `DEFAULT_TTS_LANG=id`), `steps` (1–16), `seed`, `normalize` |

- `pcm` = 16-bit LE mono at **24 kHz**, the same as OpenAI, so existing clients play it correctly; resampled from 44.1 kHz. `wav` keeps 44.1 kHz.
- **Streaming is the default:** chunked transfer, with audio bytes flushed per chunk. A streaming `wav` uses a header with data size `0xFFFFFFFF`, like OpenAI's streaming wav.
- **Errors** use the OpenAI shape: `{"error":{"message","type","param","code"}}`.
- **Auth:** `Authorization: Bearer <key>`.
  - Phase 1: keys come from `TTS_API_KEYS` (comma-separated, secret, constant-time compare). With no key configured, the API is reachable from loopback only.
  - Phase 2: per-user keys via the better-auth `apiKey` plugin, with per-key rate limits and usage counts.

### 5.2 Other endpoints

- `GET /v1/models`: OpenAI list shape.
- `GET /v1/audio/voices` (extension): id, gender, sample URL.
- `GET /api/health`, `GET /api/ready`: readiness includes asset status, workers warm, and queue depth.
- Response headers on audio: `X-TTS-Engine: supertonic-3`, `X-AI-Generated: true` (OpenRAIL-M Attachment A disclaimer).

## 6. Playground (`/playground`)

- **Inputs:** text area with a char counter (4096), voice picker with preview samples, lang, speed, steps, format, and a stream toggle.
- **Playback:** plays while streaming. `fetch` streams PCM, and chunks are scheduled on the Web Audio API with gapless buffer scheduling. Download button for the full file.
- **Metrics per run:** time to first audio, total time, audio duration, RTF, queue wait.
- **Code snippets:** generates `curl`, OpenAI Python SDK and OpenAI JS SDK snippets for the current settings, with `base_url` filled in.
- **Access:**
  - Phase 1: protected by the same API key, which the user pastes into the page and which is kept in `sessionStorage`. Open on loopback.
  - Phase 2: logged-in users.
- **Notices:** shows the OpenRAIL-M use-restriction notice and the AI-generated disclaimer.
- Follows `prompt.md` §5 UI/UX standards (shadcn/ui, i18n en + id, a11y).

## 7. Amendments to `prompt.md`

| `prompt.md` | Change | Why |
|---|---|---|
| §7 "ONE executable … no external files needed at runtime" | One executable + assets downloaded or imported into `DATA_DIR` (§2) | Model 383 MB; native runtime library cannot load from inside the binary |
| §7 target `linux-arm64-android` | Dropped | No onnxruntime prebuilt for Android/Bun |
| §1.2 env vars | Add `ASSETS_DIR`, `MODEL_BASE_URL`, `ASSETS_AUTO_DOWNLOAD`, `TTS_WORKERS`, `TTS_THREADS`, `TTS_DEFAULT_STEPS`, `TTS_QUEUE_MAX`, `TTS_REQUEST_TIMEOUT_MS`, `TTS_API_KEYS` (secret), `DEFAULT_TTS_LANG`, `TTS_VOICE_ALIASES` | Config schema stays the single source of truth |
| §2.2 commands | Add `app assets status\|pull\|import\|verify`, `app tts say "<text>" -o out.wav` | Ops + quick local test |
| §1.4 E wizard | Add a "Download voice engine" step before Review | §2.2 |
| §3 roles | `user` can use the playground and own API keys. `admin` sees usage per user. `super_admin` manages engine settings | API is the product |
| §6 security | Rate limit `/v1/*` per key and per IP | Public API |
| §1.2 `DEFAULT_LOCALE` | UI language only. TTS language is `DEFAULT_TTS_LANG` | Separate concerns |

### Cloudflare (proxy or Tunnel; Workers are out of scope because the model exceeds their limits)

- The first audio bytes arrive within a few seconds, so the 100 s origin-response timeout (524) is never hit. Hard cap: `input` ≤ 4096 chars.
- Audio responses set `Cache-Control: no-store` and `X-Accel-Buffering: no`, and no `Content-Length` when streaming. Do not gzip audio.
- `TRUST_PROXY=true` reads `CF-Connecting-IP` for rate limits.
- Docs include a `cloudflared` Tunnel example next to the nginx and Caddy examples.

## 8. Acceptance criteria

### Phase 1
- [ ] Fresh folder: the binary starts, reports missing assets, downloads and verifies them, then serves TTS without a restart.
- [ ] `app assets import ~/.wibu/tts/model` works offline. A corrupt file is detected and re-fetched.
- [ ] Killing the download mid-way and restarting resumes from the `.part` file.
- [ ] The OpenAI Python SDK `client.audio.speech.create(model="tts-1", voice="alloy", input=…)` against our `base_url` returns playable audio, streamed and non-streamed.
- [ ] `response_format=pcm` plays correctly in a client that assumes OpenAI's 24 kHz PCM.
- [ ] Time to first audio ≤ 1.5 s for a 2-sentence input on the M1 test box (spike baseline 2.2–3.6 s for a full sentence).
- [ ] RTF ≤ 0.4 with 1 worker / 2 threads. While synthesizing, the main thread's event-loop lag stays < 50 ms.
- [ ] Queue full → 429 with `Retry-After`. Client disconnect stops synthesis.
- [ ] Indonesian normalization: `Rp 15.000`, `17 Agustus 1945`, `pk. 08.30`, `3,5%`, `dr.` are read correctly (listening check + unit tests on normalized text).
- [ ] Playground streams audio, shows metrics, and generates working snippets.
- [ ] Works through a Cloudflare Tunnel for a 4096-char input without a 524.
- [ ] Tests (`bun test`): asset verify/resume, manifest checks, chunker, normalizer, OpenAI request validation and error shape, queue limits, worker message contract.

### Phase 2 / 3
`prompt.md` §11, with §7 amendments applied.

## 9. Resolved questions

| Question | Answer | Who / when |
|---|---|---|
| Where is the model mirrored? | GitHub Release of this public repo, tag `assets-supertonic3-v1`, with a Hugging Face mirror as fallback (no credit card available for S3/R2) | Owner, 2026-12-06 |
| Repo visibility | Public: one repo for code and assets | Owner, 2026-12-06 |
| `mp3`/`opus` in Phase 1? | Default: no. Ship `wav`/`pcm` first; `opus` + `mp3` in Phase 1b (bandwidth over Cloudflare) | Manager default, owner may override |
| Minimum target machine | Default: 2 vCPU / 2 GB RAM, `TTS_WORKERS=1`. 1 GB to be measured in P1-11 | Manager default, owner may override |
