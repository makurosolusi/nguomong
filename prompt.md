Build: Flexible Full-stack Bun + Elysia + React Stack (env-less, env-friendly, single binary)
Role
You are a senior full-stack engineer. Build a production-ready, highly flexible starter stack that is easy to develop and easy to ship. It must follow industry-standard UI/UX, security, DX, and CLI conventions. Do not leave TODOs or placeholder logic in core flows.
Tech Stack (use exactly these)
Runtime & package manager: Bun (latest stable)
Backend: ElysiaJS, serving the React frontend natively through Bun's HTML imports / fullstack bundling (single origin, no separate Vite server)
API docs: @elysiajs/openapi (Scalar UI) at /api/docs
Frontend: React (latest) + React Router (latest)
UI: shadcn/ui + Tailwind CSS v4 + lucide-react
Forms & validation: react-hook-form + zod (shared schemas between client and server)
Server state: TanStack Query + Eden Treaty (end-to-end type-safe client)
Database: SQLite via bun:sqlite, WAL mode, foreign keys on
ORM: Drizzle ORM (drizzle-orm/bun-sqlite) + drizzle-kit
Auth: better-auth (Drizzle adapter): email + password, Google OAuth, and the admin plugin (roles, ban, impersonation)
i18n: react-i18next. English is the default and fallback; Indonesian (id) is optional
Tests: bun test

1. Configuration System (env-less AND env-friendly)
1.1 Precedence (highest wins)
CLI flags (--port 3000)
Process environment, including inline vars (HOST=0.0.0.0 PORT=3000 ./app) and vars from Docker or systemd
Env files passed explicitly with -e/--env &lt;path&gt; (repeatable; a later file overrides an earlier one)
Auto-loaded env files in the working directory, in this order: .env, .env.local, .env.{NODE\_ENV}, .env.{NODE\_ENV}.local. Disable with --no-env-file.
DB settings (values saved by the setup wizard or /dev/settings)
Built-in defaults
Requirements:
Implement your own env loader so the precedence above is deterministic in both bun run and the compiled binary. Do not rely on Bun's implicit .env autoload.
Define all config in ONE typed schema (zod) with key, env var name, CLI flag, type, default, secret: boolean, restartRequired: boolean, and description. The CLI help, env list, .env.example, --docs, and the /dev/settings UI are ALL generated from this schema (single source of truth).
Validate at boot. An invalid value causes a clear error naming the source (e.g. PORT="abc" from .env.local: expected integer 1-65535) and exits with code 78.
In /dev/settings, any key that is set by a flag, env, or env file is shown read-only with a badge "Set via environment (source)". The DB value is kept but ignored.
Secrets are masked everywhere: logs, the API, the UI, and config list (unless --reveal is passed).
1.2 Supported environment variables (minimum)
Var
Flag
Default
Notes
PORT
-p, --port
3000

HOST
-H, --host
127.0.0.1 in dev, 0.0.0.0 in production/binary

BASE\_URL
--base-url
auto-detected
Public URL, used by OAuth callbacks
DATA\_DIR
-d, --data-dir
./data next to the executable

DB\_PATH
--db
$DATA\_DIR/app.db

NODE\_ENV
--mode
production for the binary
development, production, or test
LOG\_LEVEL
--log-level
info
trace, debug, info, warn, error, or silent
LOG\_FORMAT
--log-format
pretty on a TTY, otherwise json

BETTER\_AUTH\_SECRET
–
auto-generated and persisted

GOOGLE\_CLIENT\_ID / GOOGLE\_CLIENT\_SECRET
–
–

DEFAULT\_LOCALE
–
en
en or id
TRUST\_PROXY
--trust-proxy
false
Honor X-Forwarded-\* headers behind nginx/Caddy/Cloudflare
CORS\_ORIGINS / TRUSTED\_ORIGINS
–
the base URL
Comma-separated
DISABLE\_SIGNUP
–
false

RATE\_LIMIT\_ENABLED
–
true

SMTP\_HOST, SMTP\_PORT, SMTP\_USER, SMTP\_PASS, SMTP\_FROM
–
–
Optional
SETUP\_TOKEN
–
auto-generated
Preset the token for automated deploys
SETUP\_ADMIN\_EMAIL, SETUP\_ADMIN\_PASSWORD, SETUP\_ADMIN\_NAME, SETUP\_APP\_NAME
–
–
Headless setup: if set on first run, create the super\_admin and skip the wizard
OWNER\_EMAIL
--owner-email
–
Google email(s) allowed to claim the instance; see §1.4 A
CLAIM\_MODE
--claim-mode
auto
owner-email, token, or first-login (dev only); see §1.4 A
NO\_COLOR
--no-color
–
Standard convention
1.3 First run (no config at all)
Create DATA\_DIR, create the DB, and run the embedded migrations.
Generate BETTER\_AUTH\_SECRET (cryptographically secure) and persist it (DB or data/secret.key, file mode 0600). Never regenerate it if it already exists.
If headless setup env vars are present, claim the instance automatically (§1.4 I). If OWNER\_EMAIL is set, wait for that owner's Google login (§1.4 A). Otherwise generate a one-time setup token, which is:
printed in a highlighted box in the log, together with the setup URL,
written to data/setup-token.txt,
shown by ./app setup-token.
Until the instance is claimed, every route redirects to /setup (see §1.4).
1.4 Instance Claim Flow (first Google login → super\_admin)
"Claiming" means the first owner proves they control the server and becomes the first super\_admin (Developer). Google login is the primary claim method; email + password is the fallback. Instance state is stored in the DB: unclaimed → claiming → claimed.
Core principle: "the first Google login becomes super\_admin" must never be a plain race that any visitor (or a bot scanning new servers) can win. Every claim mode below ties the claim to something only the server owner controls: the server environment, the server log/file system, or local-only access.
A. Claim modes (CLAIM\_MODE)
Mode
How it works
When to use
owner-email
Auto-selected when OWNER\_EMAIL is set. The first Google login whose verified email matches OWNER\_EMAIL (case-insensitive, comma-separated list allowed) becomes super\_admin. No token needed.
Production, Docker, VPS, CI (most practical)
token (default when OWNER\_EMAIL is not set)
The owner opens the one-time magic claim link from the log, then clicks "Continue with Google".
Env-less mode
first-login
The first Google login wins, with no other check.
Development only. Refused unless --mode development AND TRUST\_PROXY=false AND the request comes from loopback (127.0.0.1 / ::1). Loud warning in the startup banner.
Resolution: an explicit CLAIM\_MODE wins. Otherwise use owner-email if OWNER\_EMAIL is set, else token. An invalid combination (e.g. first-login in production) is a config error (exit 78).
B. Google credentials (the chicken-and-egg problem) Google login needs a client ID and secret before anyone can log in.
If GOOGLE\_CLIENT\_ID / GOOGLE\_CLIENT\_SECRET come from env, the claim screen shows "Continue with Google" immediately.
If not (env-less), the credentials must be entered in the wizard, and that step is protected by the claim token. Otherwise a stranger could plug in their own Google app. Show the exact Authorized redirect URI with a copy button, a short step-by-step guide to creating the OAuth client in Google Cloud Console, and a "Test configuration" button.
C. First open (state: unclaimed)
Every route (UI and API, except /api/health and /api/ready) redirects to /setup, or returns 503 {"code":"INSTANCE\_NOT\_CLAIMED"} for API calls.
/setup shows a clean "Claim this instance" screen adapted to the claim mode:
owner-email: "Sign in with Google as the owner account to finish setup", plus a "Continue with Google" button. Do not reveal the configured email; show only a masked hint like k\*\*\*@gmail.com.

token: explain where to find the magic link or token, listed as three options, each with a copy button:

the server terminal/log (startup banner)
the file &lt;DATA\_DIR&gt;/setup-token.txt (show the resolved absolute path)
the command ./app setup-token (or bun run cli setup-token in dev)
Also show a paste-friendly token input as a manual fallback.

Visitors without a valid claim path see nothing else: no version, no config, no user data.
D. Magic claim link & token rules (token mode)
The startup banner prints a clickable link: Claim this instance: &lt;BASE\_URL&gt;/setup?token=XXXX-XXXX-…
At least 32 bytes of randomness, shown in a readable grouped format.
When the link is opened, the server immediately exchanges the token for a short-lived, httpOnly claim session cookie (e.g. 30 min) and the client removes the token from the address bar (history.replaceState), so it does not stay in browser history or proxy logs.
The token expires after 24h. An expired token is regenerated on the next start or by ./app setup-token --regenerate.
Constant-time comparison, rate-limited (e.g. 5 attempts per 15 min per IP), and failed attempts are logged. The token is NEVER exposed through any API response.
E. Wizard steps A multi-step form with a progress bar, back/next navigation, validation, and resumable progress stored server-side.
owner-email mode: a single step. Click "Continue with Google", then complete the short app basics (app name and language, prefilled with defaults) and finish.
token mode (after the magic link or a valid token):
App basics: app name, base URL (auto-detected, editable), default language (EN/ID).
Google OAuth: skipped automatically if the credentials come from env.
Claim owner account: "Continue with Google" (primary, large button). Secondary link: "Use email & password instead" (name, email, password with a strength meter).
Review & finish.
F. Google claim validation
Require email\_verified = true from Google.
In owner-email mode, a Google login with a non-matching email is not granted the role. It shows "This account is not the owner of this instance", and no user is created while the instance is unclaimed.
The OAuth state parameter must be bound to the claim session, so a callback cannot be replayed by another browser.
G. Finishing the claim (atomic)
In ONE DB transaction: check the state is still not claimed → create or link the owner user (with the Google account linked) with role super\_admin → save settings → set the state to claimed → invalidate the token.
If two people try at the same time, only the first succeeds. The second sees "This instance has already been claimed" with a link to /login.
Then delete setup-token.txt, write an audit\_log entry (instance.claimed, with method google / password / headless / cli, IP, and user agent), log the owner in, and redirect to /dev with a welcome/onboarding checklist (e.g. configure SMTP, invite admins, review settings).
H. After the claim (state: claimed)
/setup returns 404 permanently, and every setup API endpoint is disabled.
./app setup-token prints "Instance already claimed" and exits with code 1. --regenerate is refused.
From then on, a Google login with an email listed in OWNER\_EMAIL is still only a normal login: it does not re-grant roles. Role changes are made in /dev/users or through the CLI.
Access recovery is only done through the CLI on the server: ./app user reset-password &lt;email&gt; or ./app user set-role &lt;email&gt; super\_admin.
I. Other claim methods
Headless claim (Docker/CI, without a browser): SETUP\_ADMIN\_EMAIL + SETUP\_ADMIN\_PASSWORD (+ optional SETUP\_ADMIN\_NAME, SETUP\_APP\_NAME) on first start claim the instance with a password account. The same atomic rules apply. The password value is never logged. For a Google-only owner, prefer OWNER\_EMAIL.
CLI claim: ./app claim --email &lt;e&gt; \[--name &lt;n&gt;\] prompts for the password on a TTY, or reads it from --password-stdin. ./app claim --google &lt;email&gt; pre-registers the owner email (equivalent to OWNER\_EMAIL, but saved in the DB), so the next matching Google login completes the claim.
Auth-related changes (e.g. Google credentials) apply without a restart by reloading the better-auth instance. Keys marked restartRequired show a "restart required" notice.

2. CLI (same entrypoint for bun run cli and the compiled binary)
Follow POSIX/GNU conventions:
short and long flags (-p 3000, --port=3000, --port 3000)
-- ends option parsing
unknown flags cause an error with a "did you mean" suggestion
colors only on a TTY
--json for machine-readable output
every command supports -h
2.1 Global flags
Flag
Description
-h, --help
Help for the CLI or a subcommand (generated, with examples)
-v, --version
Print the version. --version --json also prints commit, build date, Bun version, and platform
-p, --port &lt;n&gt;
Port
-H, --host &lt;addr&gt;
Bind host
-d, --data-dir &lt;path&gt;
Data directory
-e, --env &lt;path&gt;
Load an env file (repeatable)
--no-env-file
Do not auto-load .env\* files
--base-url &lt;url&gt;
Public URL
--mode &lt;env&gt;
development, production, or test
--log-level &lt;lvl&gt;, --log-format &lt;fmt&gt;
Logging
-q, --quiet / --verbose
Less or more output
--no-color
Disable colors
--json
JSON output for scripting
-y, --yes
Skip confirmation prompts (CI)
--open
Open the browser after the server starts
--docs
Print the full embedded documentation (Markdown) to stdout; pipe-friendly. --docs --open opens /api/docs
2.2 Commands
app \[serve\]                  Start server (default command)
app setup-token \[--regenerate\]
app claim --email &lt;e&gt; \[--name &lt;n&gt;\] \[--password-stdin\]
app claim --google &lt;email&gt;   Pre-register the owner Google email
app user list|create|delete|reset-password &lt;email&gt;|set-role &lt;email&gt; &lt;role&gt;|ban|unban &lt;email&gt;
app migrate \[status|up\]
app db path|backup \[file\]|restore &lt;file&gt;|vacuum
app config list \[--reveal\]|get &lt;key&gt;|set &lt;key&gt; &lt;value&gt;|unset &lt;key&gt;
app env list                 Every supported var with its current value, source, and default (masked)
app env example              Print a full .env.example generated from the schema
app secret rotate            Rotate BETTER\_AUTH\_SECRET (with warning: all sessions are invalidated)
app doctor                   Check data dir permissions, DB integrity, migrations, port availability, config validity, OAuth config, and base URL reachability
app docs \[--open\]            Same as --docs
app completion bash|zsh|fish|powershell
app version

2.3 Behavior
Exit codes: 0 OK, 1 general error, 2 usage error, 69 unavailable (e.g. port in use), 78 config error.
Interactive prompts (password input, confirmations) when running on a TTY. Fail with a clear message when running non-interactively unless --yes or the values are passed as flags or stdin.
serve startup banner: version, mode, URL(s), data dir, DB path, config sources used, and the setup token if setup is pending.
Graceful shutdown on SIGINT/SIGTERM.
2.4 Examples that must work
./app
OWNER\_EMAIL=me@gmail.com GOOGLE\_CLIENT\_ID=... GOOGLE\_CLIENT\_SECRET=... ./app
./app -p 8080 -H 0.0.0.0
HOST=0.0.0.0 PORT=3000 ./app
./app -e .env.production -e .env.secrets
LOG\_LEVEL=debug ./app serve --log-format json
./app user set-role me@x.com super\_admin
./app env example > .env.example
./app --docs | less
./app doctor --json


3. Roles & Access Control
Roles: user, admin, super\_admin. In the UI, super\_admin is labelled "Developer" (god mode).
Role
Default page
Accessible areas
user
/app
/app/\*, /profile
admin
/admin
/admin/\*, /app/\*, /profile
super\_admin (Developer)
/dev
everything
Rules:
Enforce access on the server (Elysia guards/macros on every route) AND on the client (React Router protected layouts/loaders).
Unauthorized users get a proper 403 page. Unauthenticated users are redirected to /login?redirect=....
New signups always get user.
An admin can manage user accounts only and can never grant elevated roles.
Only a super\_admin can change roles. The last super\_admin can never be demoted or deleted.
Impersonation shows a persistent banner with a "Stop impersonating" button.
Every role change, ban, impersonation, and settings change goes to audit\_log.
4. Pages
Public: /login, /register, /forgot-password, /reset-password, /setup, 403, 404, 500
User: /app (dashboard), /profile (name, avatar, language, theme, password, linked Google account, active sessions, delete account)
Admin: /admin (stats overview), /admin/users (data table with search, filter, sort, pagination, ban/unban)
Developer: /dev (system info), /dev/users (role management + impersonate), /dev/settings (schema-driven; env-locked keys are read-only), /dev/audit-log, /dev/logs, link to /api/docs
5. UI/UX Standards
Responsive app shell: collapsible sidebar, breadcrumbs, language switcher, theme toggle, and user menu. Navigation items depend on the user's role.
Light, dark, and system theme with no flash on load.
Loading skeletons, empty states, error states with retry, sonner toasts, and confirm dialogs for destructive actions.
Inline validation, loading and disabled states on buttons, and no double-submit.
Accessibility: keyboard navigation, focus rings, ARIA labels, WCAG AA contrast.
All strings go through i18n. Dates and numbers are formatted by locale.
6. Security
httpOnly, sameSite cookies (secure over HTTPS)
Rate limiting on auth and setup endpoints
Security headers
Validate all input
Never log secrets
If no SMTP is configured, write verification and reset links to the server log and show a notice in /dev
7. Build & Shipping
bun run build:binary → bun build --compile --minify produces ONE executable that embeds the backend, the React bundle, the assets, the SQL migrations, and the docs (no external files needed at runtime).
Cross-compile scripts: build:binary:linux-x64, linux-arm64, linux-arm64-android, darwin-arm64, darwin-x64, windows-x64.
Inject version, commit, and build date at build time.
Include:
Dockerfile: multi-stage build ending in a minimal image containing only the binary, with a /data volume, healthcheck, and non-root user
docker-compose.yml
systemd unit example
nginx/Caddy reverse proxy example (with TRUST\_PROXY)
GitHub Actions workflow: test, then build binaries for all targets, then attach them to a GitHub Release with checksums
8. Scripts (package.json)
dev (hot reload), build, build:binary, build:binary:\*, start, cli, db:generate, db:migrate, db:studio, lint, typecheck, test
9. Project Structure
src/server: routes, auth, db, config schema + loader, cli, logger
src/client: routes, components, features, i18n
src/shared: zod schemas, role constants, types
drizzle/: migrations
docs/: embedded into the binary
Strict TypeScript, no any.
10. Operational
Structured logs with request IDs
GET /api/health (liveness) and GET /api/ready (DB check)
Graceful shutdown
11. Acceptance Criteria
\[ \] Fresh clone → bun install && bun run dev works with no .env, and the wizard completes
\[ \] The binary copied alone into an empty folder → ./app works, creates ./data, and the wizard works
\[ \] HOST=0.0.0.0 PORT=4000 ./app, ./app -p 4000, and ./app -e custom.env all apply, following the documented precedence
\[ \] OWNER\_EMAIL=me@gmail.com + Google env → the first Google login as that email becomes super\_admin with no token; a different Google account is rejected and no user is created
\[ \] Env-less: the magic link from the log → Google credentials step → "Continue with Google" → super\_admin, and the token is removed from the URL
\[ \] First open in token mode shows all three token locations and the correct absolute file path
\[ \] Email + password fallback works, and the wizard resumes after the browser is closed mid-way
\[ \] Two simultaneous claim attempts result in exactly one super\_admin
\[ \] After the claim, /setup returns 404, setup-token is refused, and an OWNER\_EMAIL login does not re-grant roles
\[ \] CLAIM\_MODE=first-login is refused in production mode, when TRUST\_PROXY=true, and for non-loopback requests
\[ \] A key set via env shows as locked in /dev/settings
\[ \] Headless setup through SETUP\_ADMIN\_\* works in Docker without opening the wizard
\[ \] -h, -v, --docs, env list, env example, doctor, and completion all work, and --json output is valid JSON
\[ \] Each role lands on its correct page, and forbidden routes return 403 in both the API and the UI
\[ \] Google login works after configuring it without a restart
\[ \] Switching between EN and ID changes the whole UI
\[ \] Tests cover config precedence, the env file loader, CLI argument parsing, the setup token flow, and role guards
\[ \] README: quick start, configuration and precedence, CLI reference, Google OAuth setup, and deployment (binary, Docker, systemd)




untuk mengimplementasikan [https://huggingface.co/Supertone/supertonic-3 salah satunya melayani emamnggilan api bertipe seperti openai agar familiar , jadi nantinya  bisa melayani tts api , lalu dan juga ada playgroundnya jadi bisa mencobanya juga di browser , lalu project diefesiensi untuk mesin dengan source terbatas , baik cara stream , chunk dan lainnya](https://huggingface.co/Supertone/supertonic-3)  dan ramah terhadap keterbatasan claudflare

