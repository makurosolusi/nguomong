# Benchmarks (P1-10)

Measured on 2026-12-06 with the scripts in `bench/`. Server started from source (`bun src/server/main.ts serve`), model imported with
`assets import`, Indonesian input, voice F1, WAV streaming, `TTS_WORKERS=1` unless noted.

## Machine and caveats

- Apple M1, 8 cores, 8 GB RAM, macOS (Darwin 24.5), Bun 1.4.2, onnxruntime-node 1.31.1.
- **The box was shared**: load average was 4 to 7 during the runs (other tooling running), so every number is pessimistic and noisy (about +-25%, as in the spike).
- Peak RSS is the maximum of `ps` samples every 100 ms for the whole server process (main thread plus workers). It can miss short spikes.
- `queue ms` is the server's own `X-Queue-Ms` estimate; it is 0 for single requests. Queueing under load shows up in TTFA.
- TTFA = request sent to first body byte (client side, loopback).

## Method

`bun bench/run.ts [matrix|conc|queue|lag|wavs|all]`, `bun bench/tunnel.ts` (needs `CLOUDFLARED=<path>`), `bun bench/docker.ts` (needs Docker).
Medians of 3 runs. The 4015-char paragraph (the largest sentence-aligned text under 4096 chars) ran once per step count, only at threads=2, because one run takes 65 to 120 s.

## Single request

| input | steps | threads | TTFA s | total s | audio s | RTF |
| --- | --- | --- | --- | --- | --- | --- |
| short (1 sentence) | 4 | 1 | 1.56 | 1.56 | 4.5 | 0.35 |
| short | 6 | 1 | 3.38 | 3.38 | 4.5 | 0.75 |
| short | 8 | 1 | 2.93 | 2.93 | 4.5 | 0.65 |
| 2 sentences | 4 | 1 | 2.66 | 4.98 | 9.2 | 0.54 |
| 2 sentences | 6 | 1 | 2.22 | 4.72 | 9.2 | 0.51 |
| 2 sentences | 8 | 1 | 2.97 | 6.32 | 9.2 | 0.68 |
| short | 4 | 2 | 1.18 | 1.18 | 4.5 | 0.26 |
| short | 6 | 2 | 1.36 | 1.36 | 4.5 | 0.30 |
| short | 8 | 2 | 1.68 | 1.68 | 4.5 | 0.37 |
| **2 sentences** | 4 | 2 | **0.90** | 1.91 | 9.2 | 0.21 |
| **2 sentences** | 6 | 2 | **1.29** | 2.66 | 9.2 | 0.29 |
| **2 sentences** | 8 | 2 | **1.46** | 3.05 | 9.2 | 0.33 |
| 4015 chars | 4 | 2 | 0.79 | 64.5 | 310.4 | 0.21 |
| 4015 chars | 6 | 2 | 1.33 | 87.5 | 310.4 | 0.28 |
| 4015 chars | 8 | 2 | 1.52 | 119.0 | 310.4 | 0.38 |
| short | 4 | 4 | 0.97 | 0.97 | 4.5 | 0.21 |
| short | 6 | 4 | 1.23 | 1.23 | 4.5 | 0.27 |
| short | 8 | 4 | 1.65 | 1.65 | 4.5 | 0.37 |
| 2 sentences | 6 | 4 | 1.72 | 3.99 | 9.2 | 0.43 |
| 2 sentences | 8 | 4 | 2.39 | 5.14 | 9.2 | 0.56 |

Threads=1 and threads=4 numbers are noisy (shared box); read them as "not better than threads=2", not as exact values.

Peak RSS: 461 MB (threads 1), 470 to 540 MB (threads 2; 536 to 540 MB after the 4015-char runs), 537 MB (threads 4). One worker needs roughly 0.55 GB of RAM for the process, before the OS and anything else.

## SPEC section 8 targets (this box, threads=2, 1 worker)

| target | steps 8 (default) | steps 6 | steps 4 |
| --- | --- | --- | --- |
| TTFA <= 1.5 s, 2 sentences | 1.46 s (barely; fails on a loaded box: 1.61 s in the `wavs` run) | 1.29 s | 0.90 s |
| RTF <= 0.4 | 0.33 (2 sentences), 0.38 (4015 chars) | 0.29 / 0.28 | 0.21 / 0.21 |
| event-loop lag < 50 ms | see below | | |

**Event-loop lag** (`bun bench/run.ts lag`, 10 x 2-sentence requests, steps 8): `/api/health` round trip during synthesis, p50 0.36 ms, p99 6.1 ms, max 26.5 ms, 0 samples above 50 ms (3448 samples). The bench process's own timer drift was max 11 ms, so the probe itself is clean. In the longer `matrix` run (26 449 samples across all step counts and the 4015-char paragraph) one sample reached 149 ms with p99 4.0 ms; the bench client was competing with other load at that time, so it is unattributed (client or server), not a confirmed stall.

## Concurrency (4 parallel 2-sentence requests, steps 8, threads 2, 3 rounds)

| workers | ok | TTFA p50 / p95 s | total p50 / p95 s | round wall s | peak RSS MB |
| --- | --- | --- | --- | --- | --- |
| 1 | 12/12 | 3.42 / 7.27 | 10.41 / 15.39 | 12.89 | 484 |
| 2 | 12/12 | 3.39 / 6.77 | 10.14 / 15.06 | 10.51 | 870 |

A second worker costs about +390 MB and cut the round wall time by only 18%, because both workers share the same 8 loaded cores. On a 2-vCPU host a second worker will not help.

## Queue full (`TTS_QUEUE_MAX=2`, 1 worker, 6 parallel ~300-char requests)

3 requests got 200 (one running, two queued), 3 got `429 server_busy` with `Retry-After: 2` in 0.02 s. Meets the SPEC criterion.

## 1 GB box (Docker `--cpus=2 --memory=1g`)

**NOT RUN.** Docker is not usable on this machine: `/usr/local/bin/docker` and `orb` are dangling symlinks into a missing `OrbStack.app`; Colima is installed but not running; Podman has no machine. `bun bench/docker.ts build` was verified (the linux-arm64 binary compiles, 82 MB), but the container run (`bun bench/docker.ts`) has not been executed, so the script is untested.
Indirect evidence only: one worker peaks at 470 to 540 MB RSS on macOS. Linux RSS differs, so whether 1 GB survives (OOM) is **unknown**. Treat 2 GB as the minimum until the container run is done.

## Cloudflare Tunnel (trycloudflare quick tunnel, 4015-char input, `TTS_API_KEYS` set)

`bun bench/tunnel.ts`, `cloudflared` 2025.4.2. No 524 in any run, and the first byte always arrived in 1.6 to 2.2 s, but **the result is not a clean pass**:

| run | wav stream | then SSE |
| --- | --- | --- |
| 1 | 200, 27.4 MB (complete), 103.6 s, TTFA 1.89 s; bytes arrived steadily (10% / 50% / 90% at 13 / 55 / 93 s) | **502** after 0.85 s |
| 2 | 200, 24.8 MB of ~27.4 (**truncated**), 87.9 s | **502** after 2.8 s |
| 3 | 200, 13.0 MB (**truncated**), 55.2 s | **502** after 0.18 s |
| 4 | 200, 1.4 MB (**truncated**), 26.8 s | request accepted by origin, client never saw the end (>9 min, killed) |

Separate debug runs through the same kind of tunnel passed: a full 4015-char wav (95.8 s, 27.4 MB), SSE of 2 sentences (3 times), SSE of 1200 chars (25.9 s), SSE of 4015 chars cancelled after 15 s, and a 1500-char wav followed by a 4015-char SSE. The same 4015-char wav against the server directly on loopback always completed: 27 378 578 bytes in 100.5 s.
In the failing runs the origin stayed alive (`/api/health` 200 right after, no warn or error in the server log, process idle afterwards). Cause not determined; the quick tunnel is a best-effort free service and may be the cause. Open items: repeat with a named tunnel, and check whether Bun's default 10 s `idleTimeout` (not set anywhere in `src/server`, `grep idleTimeout` finds nothing) plays a part when a connection sits idle between requests.

## Recommended defaults

- `TTS_WORKERS=1`, `TTS_THREADS=2`: threads=2 has the best RTF and TTFA here; threads=1 doubles latency, threads=4 oversubscribes (and on 2 vCPUs 4 would be worse). More workers add ~390 MB each and little throughput on small hosts.
- Steps: keep **8** as the default only if quality matters more than margin: TTFA 1.46 s is right at the 1.5 s target. Steps 6 gives TTFA 1.29 s and RTF 0.29 with a 12 to 15% margin. Quality of 4/6/8 is to be judged by ear (`bench_id_2sent_steps{4,6,8}.wav`, same seed); the spike noted that 4 steps may clip.
- Minimum RAM: 1 worker uses about 0.55 GB RSS here. Recommend **2 GB** until the 1 GB container test is done.
- Queue: keep `TTS_QUEUE_MAX=16`. With 1 worker and ~3 s per 2-sentence request, the last queued request waits about 16 x 3 s = 48 s before its first byte.

## Findings for the code owner (not applied)

- `src/server/config/schema.ts:146`: the `TTS_QUEUE_MAX` description says "before 503" but the API answers 429 `server_busy` (`src/server/routes/v1.route.ts:16`).
- Possible Bun `idleTimeout` (default 10 s) not configured; see the Cloudflare section.
