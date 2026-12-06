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
