# Phase 2 — Starter stack

Goal: `prompt.md` §1–§6 and §10 on top of the Phase 1 core, with the amendments in `SPEC.md` §7.
Phase 1 config, CLI and logger are **extended here, not rewritten**.

| Id | Task | Owns | Key tests | Wave |
|---|---|---|---|---|
| P2-01 | **DB layer:** `bun:sqlite` (WAL, FK on), Drizzle schema (settings, instance state, audit_log, API usage), drizzle-kit migrations embedded in the binary, `migrate status\|up`, `db path\|backup\|restore\|vacuum` | `src/server/db/*`, `drizzle/*` | Migrations apply on an empty DB; backup → restore round-trip | W1 |
| P2-02 | **Full config system:** env-file loader (`.env`, `.env.local`, `.env.{mode}`, `.env.{mode}.local`, `-e` repeatable, `--no-env-file`), DB settings layer, secret masking, generated `env list`, `env example`, `--docs`, `config list\|get\|set\|unset` | `src/server/config/*` (extends P1-03) | Full precedence matrix from `prompt.md` §1.1; exit 78 messages name the source | W1 |
| P2-03 | **CLI polish:** "did you mean", `--`, TTY colors/`NO_COLOR`, prompts vs `--yes`/stdin, exit codes 0/1/2/69/78, `completion bash\|zsh\|fish\|powershell`, `doctor` (incl. assets + test synth), startup banner | `src/server/cli/*` (extends P1-03) | Parser table tests; `doctor --json` valid | W2 |
| P2-04 | **Auth:** better-auth + Drizzle adapter, email/password, Google OAuth (hot reload when credentials change), admin plugin (roles, ban, impersonation), `apiKey` plugin for TTS keys with per-key rate limit + usage counting; SMTP optional (links go to the log when absent) | `src/server/auth/*` | Signup → role `user`; banned user blocked; key auth on `/v1/*` | W2 |
| P2-05 | **Instance claim flow** per `prompt.md` §1.3–§1.4: modes `owner-email`/`token`/`first-login`, magic link → claim cookie + `replaceState`, token rules (≥32 bytes, 24h, constant-time, 5/15 min/IP), atomic claim transaction, headless `SETUP_ADMIN_*`, CLI `claim`, `setup-token`, wizard (+ **Download voice engine** step from SPEC §2.2) | `src/server/setup/*`, `src/client/features/setup/*` | Concurrent claims → exactly one `super_admin`; `/setup` 404 after claim; `first-login` refused in prod/proxy/non-loopback | W3 |
| P2-06 | **Roles & guards:** Elysia macros on every route + React Router protected layouts; last `super_admin` protected; audit log for role/ban/impersonation/settings | `src/server/guards/*`, `src/client/routes/*` | Each role lands on its page; forbidden → 403 in API and UI | W3 |
| P2-07 | **Pages:** `/login`, `/register`, `/forgot-password`, `/reset-password`, 403/404/500, `/app` (dashboard + **my API keys + usage**), `/profile`, `/admin`, `/admin/users`, `/dev`, `/dev/users`, `/dev/settings` (schema-driven, env-locked badges), `/dev/audit-log`, `/dev/logs`; playground moves behind login | `src/client/features/*` (except setup/playground) | Component tests for the data table and the settings lock badge | W4 |
| P2-08 | **App shell + i18n + theme:** sidebar by role, breadcrumbs, language switcher (en default, id), light/dark/system without flash, toasts, confirm dialogs, a11y | `src/client/components/*`, `src/client/i18n/*` | Switching EN↔ID changes all strings (missing-key test) | W1 |
| P2-09 | **Docs + CHANGELOG** for 0.2.0: config & precedence, CLI reference, Google OAuth setup, claim flow | `README.md`, `docs/*` | Commands in docs run | W5 |

**Waves:** W1 runs P2-01 ∥ P2-02 ∥ P2-08. W2 runs P2-03 ∥ P2-04. W3 runs P2-05 ∥ P2-06. W4 runs P2-07. W5 runs P2-09, then review.

**Exit:** `prompt.md` §11 criteria pass, except "single binary with no external files" (replaced by SPEC §7) and the Android target (dropped, D12).
