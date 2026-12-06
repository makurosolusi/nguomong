# nguomong — Plan

A self-hosted Supertonic 3 TTS server: OpenAI-compatible API, browser playground, built for
low-resource CPUs and Cloudflare. The **what** lives in [`../SPEC.md`](../SPEC.md), with the starter
stack in [`../prompt.md`](../prompt.md). This folder holds the **how and when**.

| File | Contents |
|---|---|
| [decisions.md](decisions.md) | Every decision so far, with date and evidence |
| [phase-0-setup.md](phase-0-setup.md) | Repo, tooling, asset mirror |
| [phase-1-tts-core.md](phase-1-tts-core.md) | TTS engine, assets, API, playground |
| [phase-2-starter.md](phase-2-starter.md) | Config system, claim flow, auth, roles, API keys |
| [phase-3-shipping.md](phase-3-shipping.md) | Cross-compile, Docker, CI release |
| [risks.md](risks.md) | Known risks and how each is handled |

## Status (2026-12-06)

| Phase | State | Gate to start |
|---|---|---|
| Spike (in-process Bun) | ✅ Done: `spike/onnx-bun/` | — |
| 0. Setup | ✅ Done 2026-12-06 | — |
| 1. TTS core | ✅ Built 2026-12-06 (owner acceptance pending) | Phase 0 done; P1-01 runtime-loader gate passes |
| 1b. mp3/opus | ✅ Built 2026-12-06 | Phase 1 done |
| 2. Starter | ⏳ In design | Phase 1 accepted by owner |
| 3. Shipping | Planned | Phase 2 done (Phase 1-only binaries may ship earlier on owner request) |

## Working rules for this plan

- **One branch per task** (`feature/p1-02-assets` etc.), merged to `main` after tests and review pass. Push follows the claude-manager matrix. Releases (tags) only on owner request.
- **Waves:** tasks in one wave own disjoint files and run in parallel. The next wave starts once the previous one is merged.
- **Every task:**
  - ships with `bun test` coverage, with real assertions;
  - passes typecheck and lint;
  - stays within the global file-size limits (service 300, route 150, test 400 lines).
- **Ids are stable.** Refer to tasks as `P1-04`, not by title. When a task is done, tick it and add the date plus a one-line result.
- A change to a decision goes into `decisions.md` first, then into SPEC/plan.
