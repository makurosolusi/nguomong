# Configuration

Every setting is an environment variable and a CLI flag. Precedence: **flag > process env > `-e` env files > auto-loaded env files > settings saved in the database > default**. Auto-loaded files in the working directory are `.env`, `.env.local`, `.env.{mode}` and `.env.{mode}.local` (later wins; disable with `--no-env-file`). An empty env var counts as unset. Invalid values stop the process with exit code 78 and list every bad key.

Settings saved in the database come from the setup wizard, `/dev/settings` and `config set`. A key set by a flag, env var or env file is locked: the Developer settings page marks it and `config set` warns that the saved value is ignored. Keys read before the database opens (`NODE_ENV`, `DATA_DIR`, `DB_PATH`, `LOG_FORMAT`, `CLAIM_MODE`) cannot be saved in the database.

The source of truth is `src/server/config/defs.*.ts`. These commands print the same data from the installed build:

```sh
bun src/server/main.ts env list            # value, source and default of every key (secrets masked)
bun src/server/main.ts env list --json
bun src/server/main.ts env example > .env.example
bun src/server/main.ts config list         # same, including values saved in the database
bun src/server/main.ts --help              # flags with defaults
```

Booleans accept `--<flag>` and `--no-<flag>` (for example `--no-auto-download`) as well as env values such as `true` and `false`. Lists are comma-separated. Most keys need a restart; `config set` prints "restart the server to apply" when one does.

## Keys

| Env | Flag | Default | Secret | Description |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | `--mode` | `production` when compiled, else `development` | no | Runtime mode: `development`, `production` or `test`. |
| `PORT` | `-p`, `--port` | `3000` | no | HTTP port (1-65535). |
| `HOST` | `-H`, `--host` | `127.0.0.1` in development, `0.0.0.0` otherwise | no | Bind address. |
| `DATA_DIR` | `-d`, `--data-dir` | `./data` next to the executable (compiled) or in the working directory | no | Directory for assets, the database and generated secrets. |
| `DB_PATH` | `--db` | `$DATA_DIR/app.db` | no | SQLite database file. |
| `ASSETS_DIR` | `--assets-dir` | `$DATA_DIR/assets` | no | Where model and runtime files live. |
| `MODEL_BASE_URL` | `--model-base-url` | `https://github.com/makurosolusi/nguomong/releases/download/assets-supertonic3-v1` | no | Asset mirrors, comma-separated, tried in order. Each file is fetched from `<base>/<release name>`. |
| `ASSETS_AUTO_DOWNLOAD` | `--auto-download` / `--no-auto-download` | `true` | no | Download missing assets when `serve` starts. |
| `TTS_WORKERS` | `--tts-workers` | `1` | no | Synthesis worker threads (1-64). Each uses about 0.55 GB of RAM. |
| `TTS_THREADS` | `--tts-threads` | `2` | no | ONNX intra-op threads per worker (1-64). |
| `TTS_DEFAULT_STEPS` | `--tts-steps` | `8` | no | Default diffusion steps (1-16, the same range requests accept). |
| `TTS_QUEUE_MAX` | `--tts-queue-max` | `16` | no | Max queued requests before answering 429 `server_busy` (0-10000). |
| `TTS_REQUEST_TIMEOUT_MS` | `--tts-timeout-ms` | `120000` | no | Per-request synthesis timeout (1000-3600000). |
| `TTS_API_KEYS` | `--tts-api-keys` | empty | **yes** | Accepted Bearer keys, comma-separated. Empty means keyless access only for direct loopback requests (no proxy headers); a startup warning is logged if the host is not loopback. |
| `DEFAULT_TTS_LANG` | `--default-lang` | `id` | no | Language used when a request omits `lang`. Format `id` or `en-US`. |
| `TTS_VOICE_ALIASES` | `--voice-aliases` | see below | no | OpenAI voice name to native voice mapping. JSON object or `alloy=F1,echo=M1` pairs. |
| `LOG_LEVEL` | `--log-level` | `info` | no | `trace`, `debug`, `info`, `warn`, `error` or `silent`. |
| `LOG_FORMAT` | `--log-format` | `pretty` on a TTY, else `json` | no | `pretty` or `json`. |
| `BASE_URL` | `--base-url` | unset | no | Public URL of this server (absolute URL). |
| `TRUST_PROXY` | `--trust-proxy` / `--no-trust-proxy` | `false` | no | Rate-limit by the rightmost `X-Forwarded-For` hop (behind nginx, Caddy, a tunnel). `TRUST_PROXY=cloudflare` (env only) also trusts `CF-Connecting-IP`; use it only when every request passes through Cloudflare. Does not grant keyless access. |
| `HTTP_IDLE_TIMEOUT_SEC` | `--idle-timeout` | `255` | no | Seconds without any byte moving before a connection is closed, 0-255 (0 = never). This also cuts a response stream mid-body, so the client sees a truncated 200. |
| `APP_NAME` | none | `nguomong` | no | Product name shown in the UI and emails (1-80 characters). |
| `DEFAULT_LOCALE` | none | `en` | no | Default UI language, `en` or `id`. TTS language is `DEFAULT_TTS_LANG`. |

### Accounts and first-run setup

| Env | Flag | Default | Secret | Description |
| --- | --- | --- | --- | --- |
| `BETTER_AUTH_SECRET` | none | generated on first run and persisted | **yes** | Session signing secret, at least 32 characters. If set, `secret rotate` refuses to run; change the value where it is set. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | unset | secret | Google sign-in. Set both or neither. The redirect URI is `<BASE_URL>/api/auth/callback/google`. The setup wizard can save them instead. |
| `OWNER_EMAIL` | `--owner-email` | empty | no | Comma-separated Google email(s) allowed to claim the instance. |
| `CLAIM_MODE` | `--claim-mode` | `auto` | no | `auto` (`owner-email` if `OWNER_EMAIL` is set, else `token`), `owner-email`, `token` or `first-login`. `first-login` needs `NODE_ENV=development` and `TRUST_PROXY=false`. |
| `SETUP_TOKEN` | none | generated on first run | **yes** | Preset the one-time setup token for automated deploys. It is never written to disk. |
| `SETUP_ADMIN_EMAIL`, `SETUP_ADMIN_PASSWORD` | none | unset | password | Headless claim at first start: creates the Developer account. Optional: `SETUP_ADMIN_NAME`, `SETUP_APP_NAME`. |
| `DISABLE_SIGNUP` | none | `false` | no | Refuse new self-service sign-ups. |
| `REQUIRE_APPROVAL` | none | `true` | no | New sign-ups wait for an admin to approve them. Turning it off does not approve accounts already waiting. |
| `CORS_ORIGINS`, `TRUSTED_ORIGINS` | none | the base URL | no | Comma-separated origins allowed to call the API from a browser, and origins trusted for sign-in and CSRF checks. |
| `RATE_LIMIT_ENABLED` | none | `true` | no | Rate limit auth and `/v1` requests. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | none | unset | `SMTP_PASS` | Outgoing email (optional). Without SMTP no email is sent. |

### Default voice aliases

`alloy=F1, echo=M1, fable=M2, onyx=M3, nova=F2, shimmer=F3, ash=M4, coral=F4, sage=F5, ballad=M5, verse=M1`

Setting `TTS_VOICE_ALIASES` replaces the whole table, it does not merge. Alias targets must be one of `F1`-`F5`, `M1`-`M5`; a request that uses an alias pointing elsewhere gets a 400 `voice ... is not available`.

## Examples

```sh
PORT=8080 HOST=0.0.0.0 TTS_API_KEYS=key-one,key-two bun src/server/main.ts serve
bun src/server/main.ts serve -p 8080 -H 0.0.0.0 --no-auto-download
TTS_VOICE_ALIASES='alloy=M1,nova=F5' bun src/server/main.ts serve
```

Setting `TTS_API_KEYS` through a flag leaves the key in your shell history; prefer the env var.
