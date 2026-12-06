# Risks

| # | Risk | Impact | Handling | Owner task |
|---|---|---|---|---|
| R1 | The ONNX Runtime lib cannot be preloaded from a compiled Bun binary on some OS | No single-binary UX | P1-01 gate: preload by path → re-exec with lib-path env. If both fail twice, switch to a Rust `ort` sidecar (decision recorded first) | P1-01 |
| R2 | Supertonic upstream is gone (archived; company status unverified) | No fixes, assets could disappear | Own mirror (D8) + HF fallback; hashes pinned in the manifest | P0-05/06/08 |
| R3 | Licence (OpenRAIL-M) conditions are missed when hosting the API | Licence breach | Ship `LICENSE` + use restrictions with the assets, show the notice in the playground and API docs, send `X-AI-Generated: true` | P0-05, P1-07, P1-09 |
| R4 | First-audio latency stays ~2–3 s | Feels slow | Short first chunk, warm-up, pipelined chunks; measured in P1-10 against the ≤ 1.5 s target. If missed, report numbers and options (fewer steps for the first chunk only) | P1-05, P1-10 |
| R5 | ~600 MB RSS per worker is too much for 1 GB hosts | OOM on small VPS | `TTS_WORKERS=1` default, documented sizing; measure 1 GB in P1-10 | P1-10 |
| R6 | `onnxruntime-node` blocks the event loop | API stalls | Inference only in Workers (D5); lag check in tests | P1-04 |
| R7 | Indonesian normalization gaps (numbers, abbreviations read wrong) | Wrong speech | Table-driven rules + tests; owner listening check at the Phase 1 exit | P1-05 |
| R8 | Cloudflare buffers or times out streams | Broken streaming | `no-store`, `X-Accel-Buffering: no`, no gzip on audio, Tunnel test with 4096 chars | P1-07, P1-10 |
| R9 | Public endpoint abused (bots, scraping CPU) | CPU exhaustion | Keys required off-loopback, rate limits per key/IP, bounded queue with 429 | P1-07 |
| R10 | Phase 2 scope (claim flow, admin, i18n) delays the useful product | Slow value | Phase 1 is a usable product on its own; Phase 2 starts only after owner acceptance | — |
