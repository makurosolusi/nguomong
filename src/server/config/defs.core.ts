import { resolve } from "node:path";
import { z } from "zod";
import { base, int, isUrl, toAbsolute, type ConfigDef } from "./schema";

/** Server, paths, logging and UI basics. Order matters: a default may read keys resolved before it. */
export const CORE_DEFS: ConfigDef[] = [
  {
    ...base, key: "nodeEnv", env: "NODE_ENV", flags: ["--mode"], type: "enum", scope: "boot",
    schema: z.enum(["development", "production", "test"]), expect: "development, production or test",
    default: (c) => (c.compiled ? "production" : "development"), defaultHint: "production when compiled, else development",
    description: "Runtime mode. Also selects the .env.{mode} files.",
  },
  {
    ...base, key: "port", env: "PORT", flags: ["-p", "--port"], type: "integer",
    schema: int(1, 65535), expect: "integer 1-65535", default: () => 3000, description: "HTTP port.",
  },
  {
    ...base, key: "host", env: "HOST", flags: ["-H", "--host"], type: "string",
    schema: z.string().min(1), expect: "non-empty address",
    default: (_c, r) => (r.nodeEnv === "development" ? "127.0.0.1" : "0.0.0.0"),
    defaultHint: "127.0.0.1 in development, 0.0.0.0 otherwise", description: "Bind address.",
  },
  {
    ...base, key: "dataDir", env: "DATA_DIR", flags: ["-d", "--data-dir"], type: "string", scope: "boot",
    schema: z.string().min(1), expect: "non-empty path",
    default: (c) => resolve(c.compiled ? c.execDir : c.cwd, "data"), defaultHint: "./data next to the executable (compiled) or in the cwd",
    normalize: toAbsolute, description: "Directory for assets and the database.",
  },
  {
    ...base, key: "dbPath", env: "DB_PATH", flags: ["--db"], type: "string", scope: "boot",
    schema: z.string().min(1), expect: "non-empty path", default: (_c, r) => resolve(r.dataDir ?? ".", "app.db"),
    defaultHint: "$DATA_DIR/app.db", normalize: toAbsolute, description: "SQLite database file.",
  },
  {
    ...base, key: "logLevel", env: "LOG_LEVEL", flags: ["--log-level"], type: "enum", restartRequired: false,
    schema: z.enum(["trace", "debug", "info", "warn", "error", "silent"]), expect: "trace, debug, info, warn, error or silent",
    default: () => "info", description: "Log verbosity.",
  },
  {
    ...base, key: "logFormat", env: "LOG_FORMAT", flags: ["--log-format"], type: "enum", scope: "boot",
    schema: z.enum(["pretty", "json"]), expect: "pretty or json", default: (c) => (c.isTTY ? "pretty" : "json"),
    defaultHint: "pretty on a TTY, else json", description: "Log output format.",
  },
  {
    ...base, key: "baseUrl", env: "BASE_URL", flags: ["--base-url"], type: "string",
    schema: z.string().refine(isUrl), expect: "absolute URL", default: () => undefined,
    defaultHint: "auto-detected from the request", description: "Public URL of this server (OAuth callbacks).",
  },
  {
    ...base, key: "trustProxy", env: "TRUST_PROXY", flags: ["--trust-proxy"], type: "boolean",
    schema: z.union([z.literal("cloudflare"), z.stringbool()]), expect: "boolean or cloudflare", default: () => false,
    description: "Trust the proxy's X-Forwarded-For (rightmost hop). Use cloudflare to also trust CF-Connecting-IP (only behind Cloudflare or cloudflared).",
  },
  {
    ...base, key: "idleTimeoutSec", env: "HTTP_IDLE_TIMEOUT_SEC", flags: ["--idle-timeout"], type: "integer",
    schema: int(0, 255), expect: "integer 0-255 (0 = never)", default: () => 255,
    // Bun's own default is 10 and Elysia sets 30. A streamed body is cut when no byte moves for this long: a gap between chunks while other requests hold the worker, or a client that stops reading. 255 is Bun's maximum and exceeds the per-chunk synthesis timeout (120 s).
    description: "Seconds without any byte moving before a connection is closed. This also cuts a response stream mid-body (the client sees a truncated 200).",
  },
  {
    ...base, key: "appName", env: "APP_NAME", flags: [], type: "string", restartRequired: false,
    schema: z.string().min(1).max(80), expect: "text of 1-80 characters", default: () => "nguomong",
    description: "Product name shown in the UI and emails.",
  },
  {
    ...base, key: "defaultLocale", env: "DEFAULT_LOCALE", flags: [], type: "enum", restartRequired: false,
    schema: z.enum(["en", "id"]), expect: "en or id", default: () => "en",
    description: "Default UI language. TTS language is DEFAULT_TTS_LANG.",
  },
];
