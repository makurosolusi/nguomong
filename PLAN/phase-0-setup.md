# Phase 0 — Setup

Goal: a public repo with tooling in place and the model assets mirrored, so Phase 1 can start in parallel.

| Id | Task | Owner | Output | Done |
|---|---|---|---|---|
| P0-01 | Owner creates a **public** GitHub repo and gives its name (`<user>/<repo>`) | Owner | Repo URL | [x] 2026-12-06 |
| P0-02 | `git init`, `.gitignore` (all `.env*` except `.env.example`, `data/`, `node_modules/`, `*.part`, `out/`, `spike/**/node_modules`), add the remote, first commit with `prompt.md`, `SPEC.md`, `PLAN/`, `spike/` | Manager | `main` branch | [x] 2026-12-06 |
| P0-03 | Scaffold: `bun init`, strict `tsconfig` (no `any`), ESLint + typecheck scripts, `bun test` smoke test, folder skeleton from `prompt.md` §9 (`src/server`, `src/client`, `src/shared`, `docs/`) | coder | `chore/p0-scaffold` | [x] 2026-12-06 |
| P0-04 | Pin dependencies after verifying the current versions on npm: `elysia`, `@elysiajs/openapi`, `onnxruntime-node@1.31.1`, `zod`, `react`, `react-dom`, `react-router`, `tailwindcss@4`, `lucide-react`. Shadcn components are added per need. Report licences | coder (with P0-03) | `package.json` + lockfile | [x] 2026-12-06 |
| P0-05 | Asset mirror: compute sha256 and size of every file in `~/.wibu/tts/model`, rename to flat release names (`onnx__vector_estimator.onnx`, `voice_styles__M1.json` …), add `LICENSE` + `USE_RESTRICTIONS.md` (OpenRAIL-M Attachment A), and write `assets/manifest.supertonic3-v1.json` | coder | Manifest committed; files staged in the scratch dir | [x] 2026-12-06 |
| P0-06 | Publish GitHub Release `assets-supertonic3-v1` with the P0-05 files (`gh release create`) | Releaser, **after owner OK** | Public download URLs | [x] 2026-12-06 |
| P0-07 | Download-check: fetch every URL from the manifest into an empty dir and verify the hashes | tester | Pass log | [x] 2026-12-06 |
| P0-08 | Optional fallback: mirror the same files to a Hugging Face model repo under the owner's account | Owner (needs their HF login) | HF URL in config defaults | [ ] |

Order: P0-01 → P0-02 → (P0-03 + P0-04) ∥ P0-05 → P0-06 → P0-07. P0-08 can happen anytime.

**Exit:** `bun test` and typecheck pass on the scaffold, and every manifest URL downloads with a matching hash.
