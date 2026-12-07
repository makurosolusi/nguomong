# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-06

Accounts, roles and admin pages.

### Added

- First-run setup at `/setup`. A new instance is unclaimed until you claim it. Claim modes (`CLAIM_MODE`, default `auto`): `owner-email` (the first Google sign-in with an `OWNER_EMAIL` address claims it), `token`, and `first-login` (development only, from the same machine).
- Token mode: the startup banner shows a one-time setup token and a claim link. Opening the link starts a 30-minute setup session for the wizard. The token is also saved in `DATA_DIR/setup-token.txt`; `nguomong setup-token [--regenerate]` prints it again. It expires after 24 hours. `SETUP_TOKEN` presets it.
- Setup wizard: app name, base URL and language; a Google credentials guide with a test button (shown the exact redirect URI); the voice-engine download with progress; then the claim with a password or with Google.
- Headless claim: set `SETUP_ADMIN_EMAIL` and `SETUP_ADMIN_PASSWORD` (optionally `SETUP_ADMIN_NAME`, `SETUP_APP_NAME`) and the first start creates the Developer account. `nguomong claim --email <email>` does the same from the server shell; `nguomong claim --google <email>` registers an owner Google email.
- Sign-in with email and password, and with Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`). `DISABLE_SIGNUP` turns off self-service sign-up. Password reset by email needs SMTP.
- Account approval: new sign-ups wait for an administrator (`REQUIRE_APPROVAL`, default `true`, editable at runtime in `/dev/settings`). A pending account can only open `/profile`, where a banner explains the wait and "Check again" re-reads its status; `/v1`, its API keys and the rest of the app answer 403 `account_pending` until it is approved. Admins approve or reject (with a reason) on `/admin/users` (Pending tab and count badge, overview tile, nav badge) or with `nguomong user approve <email>` and `user list --pending`; the user gets an email when SMTP is set. The claiming Developer, accounts created by an admin or the CLI, and admins are approved automatically. Turning `REQUIRE_APPROVAL` off does not approve accounts that are already waiting. **Migration `0001_account_approval`** adds `user.approval_status` (existing accounts become `approved`), `approved_at` and `approved_by`; it runs on start or with `nguomong migrate up`.
- Profile page at `/profile`: language, theme, active sessions, linked accounts and account deletion.
- Per-user API keys with the `ngm_` prefix, created at `/app/keys`, with usage per key. Send them as `Authorization: Bearer ngm_...` to `/v1`. `TTS_API_KEYS` still works.
- Roles: user, admin and Developer (`super_admin` in the API and CLI). Admins get `/admin` (overview, users, usage). Developers also get `/dev`: system info, users with roles and impersonation, settings (a badge shows keys locked by a flag or env var), audit log and logs.
- Interactive API docs at `/api/docs`.
- Settings are stored in the database and edited in `/dev/settings`. Precedence: flag > env > env files > database > default.
- CLI: `setup-token`, `claim`, `user list|create|delete|reset-password|set-role|ban|unban`, `secret rotate`, `config list|get|set|unset`, `db path|backup|restore|vacuum`, `migrate [status|up]`, `doctor`, `completion <bash|zsh|fish|powershell>`, `docs` and the global `--docs`. See [docs/configuration.md](docs/configuration.md) and [docs/deploy.md](docs/deploy.md).

### Changed

- `TRUST_PROXY=cloudflare` is now required to trust `CF-Connecting-IP`. Plain `true` uses the rightmost `X-Forwarded-For` hop. If you run behind Cloudflare, set `cloudflare`.
- The macOS Intel (`darwin-x64`) binary is no longer built: `onnxruntime-node` has no x64 macOS runtime. See `PLAN/decisions.md` D25.

### Security

- Cookie-authenticated changes under `/api/admin`, `/api/dev`, `/api/setup`, `/api/session` and `/api/me` are refused when they come from another site (CSRF origin check).
- The last active Developer cannot be demoted, banned or deleted.
- After the claim, the setup routes answer 404 for good.

## [0.1.0] - 2026-12-06

First release: a self-hosted Supertonic 3 text-to-speech server with an OpenAI-compatible API.

### Added

- `POST /v1/audio/speech`, compatible with OpenAI SDKs: `wav`, `pcm` (24 kHz), `opus` and `mp3` output, `tts-1` and `tts-1-hd` model names, OpenAI voice names mapped to the ten native voices (`F1`-`F5`, `M1`-`M5`), and SSE streaming with the extra `nguomong.chunk` event (text, timing and `char_start`/`char_end` offsets into your input).
- `GET /v1/models`, `GET /v1/audio/voices`, `GET /api/health`, `GET /api/ready`, `GET /api/meta`, `GET /api/assets/events` and `POST /api/assets/pull`. See [docs/api.md](docs/api.md).
- Browser playground at `/playground`.
- Audio streams while it is still being synthesized, with a bounded queue (429 `server_busy` when full), a per-request timeout, and cancellation when the client disconnects.
- Text cleaning, number, date and currency normalization for Indonesian and English, and sentence chunking for low time to first audio.
- Model download on start with resume and checksum verification, mirror fallback, and offline import: `assets status|pull|import|verify`.
- Bearer-key authentication (`TTS_API_KEYS`), loopback-only access when no key is set, and rate limits per key and per IP.
- `tts say "<text>"` to write a WAV file without starting the server.
- Configuration by flag or environment variable, with `env list` and `env example`. See [docs/configuration.md](docs/configuration.md).
- `TRUST_PROXY` for use behind nginx, Caddy or Cloudflare, and a guide in [docs/cloudflare.md](docs/cloudflare.md).
- Benchmarks on an Apple M1 in [docs/benchmarks.md](docs/benchmarks.md).
- `bun run build:binary` and `bun run build:all` compile single executables for linux x64/arm64, macOS arm64 and Windows x64, with the commit and build date shown in `/api/dev/info`. The binary downloads the ONNX Runtime lib for its platform together with the model.
- A `Dockerfile` (non-root, `/data` volume, healthcheck on `/api/ready`), Compose, systemd, nginx, Caddy and cloudflared examples in `deploy/`, and the install, upgrade, backup and rollback guide in [docs/deploy.md](docs/deploy.md).

### Fixed

- Long streamed responses no longer stop mid-body when other requests hold the worker: `HTTP_IDLE_TIMEOUT_SEC` defaults to 255 s (Bun's default of 10 s cut the stream).
- A client that disconnects is logged as `request cancelled` (status 499) and its remaining synthesis is stopped. A stream that ends early is logged as `response complete` or `response stream failed`.
