# Phase 2 — Design (architect, 2026-12-06; accepted by manager)

This supersedes the task split in `phase-2-starter.md`. Scope stays the same: `prompt.md` §1–§6 + SPEC §7.

## 1. Architecture

### Config
- Generalise `resolveConfig` to take **ordered layers**, highest first:
  1. flag
  2. process env
  3. `-e` files (a later file wins)
  4. the auto-loaded `.env` files, where a later file wins: `.env` < `.env.local` < `.env.{mode}` < `.env.{mode}.local`
  5. DB
  6. default
- Each value records its source as `{kind, detail}`, so an exit-78 message can name the file.
- `ConfigDef.scope: "boot"` keys (nodeEnv, dataDir, dbPath, logFormat) ignore the DB layer.
- `mode` resolves from flag > env > `-e` > `.env`/`.env.local` > default.
- The env-file parser is our own, without `${}` interpolation.
- Bun's implicit dotenv loading is disabled: `bunfig.toml` `env = false`, plus `compile.autoloadDotenv: false` in `scripts/build.ts`.
- `ConfigRuntime` boots in three steps:
  1. resolve without the DB;
  2. open the DB and migrate;
  3. resolve again with DB settings.

  `reload()` emits the keys that changed.
- `schema.ts` is split into `schema.ts` + `defs.{core,tts,auth}.ts`.

### Auth
- `AuthHolder` builds `betterAuth()` from config. The handler is mounted as `req => holder.current.handler(req)`.
- The holder **rebuilds** when the Google credentials, base URL, trusted origins, signup or SMTP settings change. This is the hot reload.
- The wrapper around the handler:
  - strips inbound `X-Forwarded-For` and sets `x-ngm-client-ip` from our `clientIp()`, because better-auth trusts XFF by default;
  - returns 404 for `/api/auth/admin/*`, so all admin actions go through our own audited routes, which also protect the last super_admin;
  - while unclaimed, allows only social sign-in and its callback, and only for an eligible claimer;
  - runs the handler inside an AsyncLocalStorage claim context.

### Claim state machine
`unclaimed → claiming(lease_id, lease_until = now + 60 s) → claimed`.

- **Lease:** a single SQL statement takes it, `UPDATE instance_state SET state='claiming' … WHERE state='unclaimed' OR lease_until < now`. The caller that gets `changes === 1` wins.
- **`user.create.before`** (while unclaimed):
  - takes the lease on the Google path, or matches the lease already held in the claim context on the password, headless and CLI paths (these call `auth.api.signUpEmail` server-side);
  - checks eligibility: a verified Google email matching OWNER_EMAIL, a valid claim cookie, or first-login from loopback in development;
  - sets role `super_admin`, or throws, in which case no user is created.
- **`user.create.after`:** one transaction sets state `claimed`, stores the owner id and the wizard settings, clears the token and claim sessions, and writes the audit row. It then deletes `setup-token.txt`.
- If user creation fails, the lease expires and the instance can be claimed again.

### Setup token
- 32 random bytes, shown in groups. The DB stores only its sha256. The plain token appears only in the banner and in `setup-token.txt` (mode 0600). It expires after 24 h.
- Exchanging the token sets the claim cookie `ngm_claim`: httpOnly, SameSite=Lax, valid 30 min. Lax survives Google's top-level redirect, which binds the OAuth callback to the same browser.
- Rate limit: 5 attempts per 15 min per IP.

### `/v1/*` authentication
Tried in this order:
1. Config `TTS_API_KEYS` (constant-time compare).
2. A user key with prefix `ngm_`, checked via `verifyApiKey`. The plugin enforces the per-key rate limit, and a key whose owner is banned is rejected.
3. The session cookie, only with `Sec-Fetch-Site: same-origin` (the playground).
4. Loopback without a key, **development only** (D16).

Each speech request upserts `api_usage_daily`.

### Playground behind login
- SPA pages are Bun static routes, which skip Elysia's hooks. Page access is therefore checked by client loaders calling `GET /api/session`; all data stays guarded on the server.
- `WEB_ROUTES` lists each SPA prefix. A `/*` route would hide `/api` and `/v1`.

## 2. Schema (drizzle-orm 0.45.x, drizzle-kit 0.31.x, better-auth 1.7.29)

**better-auth tables** (generated into `db/schema/auth.schema.ts`):
- `user`, extended with `role`, `banned`, `banReason`, `banExpires`, `locale`, `theme`
- `session`, extended with `impersonatedBy`
- `account`, `verification`, `apikey`

**App tables:**
- `settings(key PK, value, updated_at, updated_by → user SET NULL)`
- `instance_state(id = 1 CHECK, state CHECK, lease_id, lease_until, token_hash, token_expires_at, owner_user_id → user SET NULL, claim_method, claimed_at, wizard_json DEFAULT '{}')`, created with `INSERT OR IGNORE` at boot
- `claim_session(id_hash PK, expires_at idx, ip, user_agent, created_at)`
- `audit_log(id INTEGER PK AUTOINCREMENT, created_at, actor_user_id → user SET NULL, action, target_type, target_id, ip, user_agent, data_json)`, indexed on `(action, id)` and `(actor_user_id, id)`, with keyset paging (`id < cursor`)
- `api_usage_daily(day, subject, user_id, requests, chars, audio_ms, errors)`, PK `(day, subject)`, index `(user_id, day)`. `subject` is `key:<id>`, `session:<uid>` or `config:<n>`.

**Migrations in the binary:**
- `scripts/db-bundle.ts` generates `db/migrations.gen.ts`, importing each SQL file `with { type: "text" }`.
- Our own small migrator records applied migrations in drizzle's `__drizzle_migrations` format.
- A test checks that the generated file matches the drizzle journal.

## 3. Routes and guards

List endpoints take `limit ≤ 100`.

| Path | Method | Who | Notes |
|---|---|---|---|
| /api/session | GET | public | Instance state, user, role, impersonatedBy |
| /api/setup/state | GET | unclaimed | Claim mode, masked owner hint, absolute token-file path. **All `/api/setup/*` return 404 after the claim** |
| /api/setup/token | POST | unclaimed, 5 per 15 min per IP | Sets the claim cookie |
| /api/setup/wizard | GET, PUT | claim cookie | Resumable draft. Saving Google credentials rebuilds auth |
| /api/setup/google/test | POST | claim cookie | Calls Google's token endpoint with a dummy code: `invalid_grant` means OK, `invalid_client` means bad credentials |
| /api/setup/assets/{events,pull} | GET, POST | claim cookie | Reuses the asset SSE |
| /api/setup/claim/password | POST | claim cookie, or first-login on loopback | |
| /api/me/usage | GET | user | Keys use the plugin's own `/api/auth/api-key/*` routes |
| /api/admin/stats, /users, /usage | GET | admin | Paginated |
| /api/admin/users/:id/{ban,unban}, DELETE /:id | POST, DELETE | admin | An admin may target `user` accounts only; a super_admin may also target admins. Audited |
| /api/dev/info | GET | super_admin | |
| /api/dev/users/:id/{role,impersonate} | POST | super_admin | Last super_admin protected. Audited |
| /api/session/stop-impersonating | POST | impersonated session | |
| /api/dev/settings, PUT and DELETE /:key | GET, PUT, DELETE | super_admin | Values masked, `lockedBy` shown, restart flag |
| /api/dev/audit-log, /api/dev/logs | GET | super_admin | Cursor paging; logs come from an in-memory ring buffer |
| /api/docs | GET | logged-in users | |

While unclaimed, every other route returns 503 `INSTANCE_NOT_CLAIMED`, with these exceptions: health, ready, setup, the auth social and callback routes, and `/v1` with a config key (D17).

## 4. Client routes

- `/` → the role's default page, or `/login`
- **Public:** `/login`, `/register`, `/forgot-password`, `/reset-password`
- **Setup:** `/setup`
- **App shell:**
  - `/app`, `/app/keys`, `/playground`, `/profile` (user and above)
  - `/admin`, `/admin/users`, `/admin/usage` (admin and above)
  - `/dev`, `/dev/users`, `/dev/settings`, `/dev/audit-log`, `/dev/logs` (super_admin)
- `/403`, `/500`, and `*` → 404

**Visual system:**
- Reuse the playground tokens (violet→cyan, surfaces, `btn-primary`, `input`).
- Use the `Orb` for branding and empty states.
- shadcn primitives in `components/ui` are restyled with those tokens.
- Each feature registers its own strings with `registerStrings(ns, {en, id})`.

## 5. Waves and file ownership

After each wave a **wire** step runs (one coder, 20–30 min). Only wire steps edit `main.ts`, `api.ts`, `cli/commands/index.ts` and `client/routes.tsx`. Only F0 edits `package.json`.

| Task | Owns | Proving tests |
|---|---|---|
| W0 F0 Foundation | `package.json`/`bun.lock` (all Phase 2 deps, pinned), `bunfig.toml`, `scripts/build.ts`, `drizzle.config.ts`, `shared/{roles,session.schema,page.schema,setup.schema}.ts`, `cli/registry.ts` (`addCommand`), `cli/commands/index.ts`, `app.ts` (plugin list, gate hook, security headers), `api.ts` (`type Api`), `client/lib/api-client.ts` (Eden + QueryClient), `client/main.tsx`, `client/i18n/index.ts` (`registerStrings`), `web.ts` | Roles test; full suite + typecheck |
| W1 T1 DB | `server/db/**`, `drizzle/**`, `scripts/db-bundle.ts`, `auth/auth.plugins.ts`, `cli/commands/db.ts` | Migrating twice is a no-op; generated file in sync; backup→restore; `migrate status` from a compiled binary in an empty folder |
| W1 T2 Config | `config/**`, `cli/{index,help}.ts`, `cli/commands/builtin.ts` | Precedence matrix; env-file parser; `--no-env-file`; exit 78 names the file |
| W1 T3 UI kit | `components/ui/**`, `components/{data-table,confirm-dialog,toaster}.tsx` | Data-table paging and sort |
| W1 T4 Shell | `client/layouts/**`, `components/shell/**` | Nav per role; EN↔ID missing-key test |
| W2 T5 Auth | `auth/{auth.build,auth.holder,auth.hooks,mailer,secret,claim-port}.ts` | Signup → `user`; banned user blocked; Google works after rebuild without restart; faked XFF ignored; `admin/*` → 404 |
| W2 T6 Principal + usage | `auth/principal.ts`, `usage/**`, `routes/{context,v1.route,ops.route}.ts`, `app.fixtures.ts`, `main.integration.test.ts` | Key matrix; per-key 429; same-origin check; loopback only in development |
| W2 T7 Settings + audit | `settings/**`, `audit/**`, `cli/commands/config.ts` | Env-locked key refused; secrets masked; audit row written |
| W2 T8 CLI polish | `cli/{args,prompt,color,banner}.ts`, `cli/commands/{doctor,completion,docs}.ts` | `doctor --json` valid; no prompts off a TTY without `--yes` |
| W2 T9 Client routing | `client/routes.tsx`, `client/routes/**` | Loader redirects per role |
| W3 T10 Claim core | `setup/{instance.service,setup-token,claim-mode,claim-context,claim.hooks,headless}.ts`, `cli/commands/setup.ts` | **Concurrent claims → exactly one super_admin**; owner-email mismatch creates no user; first-login refused |
| W3 T11 Setup API | `setup/setup.route.ts` | 404 after claim; token never in any response; cookie flags |
| W3 T12 Wizard UI | `features/setup/**` | Resume after closing the browser; token removed from the URL |
| W3 T13 Guards + admin API | `guards/**`, `routes/{session,me,admin}.route.ts`, `shared/admin.schema.ts`, `cli/commands/user.ts` | 403 matrix; admin can't grant roles; last super_admin protected |
| W3 T14 Dev API | `routes/dev.route.ts`, `logger/index.ts`, `logger/ring.ts`, `shared/dev.schema.ts`, `cli/commands/secret.ts` | Settings lock and masking; audit and log cursors |
| W4 T15–T18 Pages | `features/{auth,profile}`; `features/{app,playground}` + `app-header.tsx`; `features/admin`; `features/dev` | Data table, settings lock badge, browser QA |
| W5 T19 Docs | `README.md`, `docs/*`, `CHANGELOG.md` 0.2.0 | Then the `prompt.md` §11 acceptance run plus isolated browser QA |

## 6. Risks
- AsyncLocalStorage inside better-auth hooks is unverified. T5 spikes it in its first 20 min. Fallback: a better-auth before-hook on the callback path.
- Pins: `@better-auth/api-key` and `@better-auth/drizzle-adapter` at 1.7.29, the same as better-auth. Stay on drizzle 0.45.
- Static SPA routes cannot carry server headers, so CSP reaches API responses only.
- Rebuilding the auth instance resets better-auth's in-memory rate-limit counters. Accepted.
- Every worktree runs `bun install` after F0 is merged.

Sources (fetched 2026-12-06): better-auth docs (api-key, admin, drizzle adapter, Elysia, database hooks, rate limit), npm better-auth 1.7.29, drizzle-orm 0.45.4, Bun env/loaders docs, Elysia macro docs.
