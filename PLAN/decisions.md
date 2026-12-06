# Decision log

Newest last. Reopen a decision only with new evidence, and record the reversal here.

| # | Date | Decision | Why / evidence | By |
|---|---|---|---|---|
| D1 | 2026-12-06 | TTS engine is **Supertonic 3** (ONNX, ~99M params, 44.1 kHz, `id` supported, OpenRAIL-M) | Only researched option with Indonesian, small size, fast CPU inference and a clear licence. Kokoro and MOSS have no `id`; the Piper `id` voice licence is unclear | Owner |
| D2 | 2026-12-06 | Upstream archived (2026-09-09) is acceptable | Inference-only ONNX model needs no patches. We own maintenance and mirror the assets | Owner |
| D3 | 2026-12-06 | **Own runtime**, not `tts-go` | Owner wants max speed and low latency; tts-go (Go) is hard to maintain. tts-go stays as a benchmark baseline only | Owner |
| D4 | 2026-12-06 | **In-process Bun + `onnxruntime-node` 1.31.1**, no Rust sidecar | Spike: RTF 0.26–0.36 vs tts-go 0.34–0.47, identical duration and RMS. Owner listening test: Bun output clearer | Owner, from spike |
| D5 | 2026-12-06 | Inference runs in a **Bun Worker** | Main-thread `session.run` starves timers (283–359 ms gaps); a Worker keeps the max gap at 12 ms | Spike |
| D6 | 2026-12-06 | Defaults: **2 intra-op threads, 8 steps** | 2 threads fastest on M1 (4/8 oversubscribe). 4 steps clips (peak 1.46) | Spike |
| D7 | 2026-12-06 | **Binary + downloaded assets**: the app checks the runtime lib and model at start, downloads missing ones (wizard step or background), and supports offline import | Model 383 MB; native lib cannot load from inside a compiled binary. Owner's idea | Owner |
| D8 | 2026-12-06 | Assets mirrored in the **GitHub Release of this repo** (tag `assets-supertonic3-v1`), HF mirror as fallback | Free, no credit card (S3/R2 not possible). 2 GiB/file limit, largest file 256 MB | Owner |
| D9 | 2026-12-06 | **Repo is public** (code + assets in one repo) | Avoids the complexity of a separate assets repo and authenticated downloads | Owner |
| D10 | 2026-12-06 | Phase 1 formats: `wav`, `pcm` (24 kHz like OpenAI). `opus`/`mp3` in Phase 1b | Smallest first release; compressed audio matters for Cloudflare bandwidth, so it follows soon | Manager default |
| D11 | 2026-12-06 | Minimum target machine: 2 vCPU / 2 GB, `TTS_WORKERS=1` | ~600 MB RSS per worker (spike). 1 GB to be measured | Manager default |
| D12 | 2026-12-06 | Dropped target `linux-arm64-android` | No onnxruntime prebuilt usable from Bun on Android | Manager |
| D13 | 2026-12-06 | Cloudflare means proxy/Tunnel in front of our server, not Workers | Model size and CPU limits exceed Workers | Manager |
| D14 | 2026-12-06 | OmniVoice out of scope | Owner uses it for STT work | Owner |
| D15 | 2026-12-06 | Compressed formats: **Ogg Opus** = libopus (BSD-3) from `@evan/opus` 1.0.3 (MIT wrapper, last release 2024-02-11), wasm file only (331 KB, native addon never loaded), own ~100-line Ogg muxer + driver; **MP3** = LAME (LGPL-2.1+) from `wasm-media-encoders` 0.7.0 (MIT wrapper, last release 2024-05-24), `mp3.wasm` only (133 KB). Both output mono 24 kHz (OpenAI PCM rate, native Opus rate, valid MPEG-2 MP3 rate); Opus 32 kbps VOIP, complexity 5; MP3 64 kbps CBR. Cost on M1 incl. resample: opus ~17 ms, mp3 ~5 ms CPU per second of audio (RTF 0.017 / 0.005, tiny next to inference RTF 0.26). LGPL approach: LAME exists only inside a separate `mp3.wasm` asset that is instantiated at runtime (never merged into our JS); the repo is public, so anyone can swap that file and rebuild the binary (`bun run build:binary`), which satisfies the relink requirement; attribution in the licence notices. Alternatives rejected: `lamejs`/`@breezystack/lamejs` (LGPL JS merged into the bundle), `opusscript`/`@evan/opus` JS wrappers (read the wasm via `fs` or load native `.node`, breaks `bun build --compile`) | Coder (P1b); owner may veto MP3 if LGPL is unwanted (drop `mp3` from `AUDIO_FORMATS`) |
| D16 | 2026-12-06 | Loopback `/v1` without a key **only in development** | A same-host proxy or tunnel arrives from 127.0.0.1 and would expose the API (Phase 1 review, finding HIGH) | Manager (owner asleep), per architect |
| D17 | 2026-12-06 | `TTS_API_KEYS` works on `/v1` before the instance is claimed | The key already proves server control; this keeps the headless TTS use case working | Manager |
| D18 | 2026-12-06 | Wizard order: Basics → Google → Download voice engine → Review → **Claim last** | Claim + settings commit in one atomic transaction | Manager |
| D19 | 2026-12-06 | DB-stored secrets stay plaintext; DB file mode 0600 | Same trust boundary as the env file; encryption later if needed | Manager |
| D20 | 2026-12-06 | `nodemailer` for SMTP | Bun has no native SMTP client | Manager |
| D21 | 2026-12-06 | shadcn/ui deps (`radix-ui`, `class-variance-authority`, `tailwind-merge`) | `prompt.md` requires shadcn | Manager |
| D22 | 2026-12-06 | `/setup` 404 after claim: drop it from the static routes at boot when claimed, `server.reload` at claim time; fallback is a client-side 404 view until restart | Bun static routes bypass Elysia | Manager |
| D23 | 2026-12-06 | Per-key rate limits use config defaults; no per-key override UI yet | Smallest useful scope | Manager |
| D24 | 2026-12-06 | Phase 2 starts before formal owner acceptance of Phase 1 | Owner order: "work on everything until done and usable", while in sleep mode | Owner |
| D25 | 2026-12-06 | Drop the darwin-x64 binary target; runtime libs are mirrored into `assets-supertonic3-v1` from the onnxruntime-node 1.31.1 npm package | onnxruntime-node 1.31.1 ships no macOS x64 lib; mirroring keeps the lib version identical to the one tested | Manager |
