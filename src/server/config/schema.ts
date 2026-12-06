import { resolve } from "node:path";
import { z } from "zod";
import { STEPS_LIMITS } from "../../shared/tts.schema";
import { DEFAULT_ASSET_BASE_URL } from "../assets/defaults";

/** Resolved runtime configuration (Phase 1 keys). Phase 2 appends keys to `CONFIG_DEFS` and this interface. */
export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  port: number;
  host: string;
  dataDir: string;
  assetsDir: string;
  modelBaseUrls: string[];
  assetsAutoDownload: boolean;
  ttsWorkers: number;
  ttsThreads: number;
  ttsDefaultSteps: number;
  ttsQueueMax: number;
  ttsRequestTimeoutMs: number;
  ttsApiKeys: string[];
  defaultTtsLang: string;
  ttsVoiceAliases: Record<string, string>;
  logLevel: "trace" | "debug" | "info" | "warn" | "error" | "silent";
  logFormat: "pretty" | "json";
  baseUrl?: string;
  trustProxy: boolean;
  idleTimeoutSec: number;
}

/** Facts about the host process that some defaults depend on. Injectable for tests. */
export interface ConfigContext {
  /** Running as a `bun build --compile` binary. */
  compiled: boolean;
  cwd: string;
  /** Directory holding the executable (only meaningful when compiled). */
  execDir: string;
  isTTY: boolean;
}

export type ConfigType = "integer" | "string" | "boolean" | "list" | "enum" | "map";

export interface ConfigDef {
  key: keyof AppConfig;
  env: string;
  /** Flags as written, e.g. ["-p", "--port"]. Booleans also accept `--no-<long>`. */
  flags: string[];
  type: ConfigType;
  /** Validates the raw string (flags and env are both strings). */
  schema: z.ZodType;
  /** Human text for "expected …" in errors and help. */
  expect: string;
  default: (ctx: ConfigContext, resolved: Partial<AppConfig>) => unknown;
  /** Human text for a default that depends on context. */
  defaultHint?: string;
  secret: boolean;
  restartRequired: boolean;
  description: string;
  /** Post-validation fix-up, e.g. resolving a path against cwd. */
  normalize?: (value: unknown, ctx: ConfigContext) => unknown;
}

export const DEFAULT_VOICE_ALIASES: Record<string, string> = {
  alloy: "F1", echo: "M1", fable: "M2", onyx: "M3", nova: "F2", shimmer: "F3",
  ash: "M4", coral: "F4", sage: "F5", ballad: "M5", verse: "M1",
};

const int = (min: number, max: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const isUrl = (s: string) => URL.canParse(s);

/** Accepts a JSON object or `alloy=F1,echo=M1`. Returns null when malformed (the pipe then rejects it). */
export function parseAliases(s: string): Record<string, unknown> | null {
  const t = s.trim();
  if (t.startsWith("{")) {
    try {
      const v: unknown = JSON.parse(t);
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  const out: Record<string, string> = {};
  for (const pair of csv(t)) {
    const [k, v, ...extra] = pair.split("=").map((x) => x.trim());
    if (!k || !v || extra.length) return null;
    out[k] = v;
  }
  return out;
}

const toAbsolute = (v: unknown, ctx: ConfigContext) => resolve(ctx.cwd, String(v));
const base = { secret: false, restartRequired: true } as const;

/** The single source of truth. CLI help, `env list`, `env example` and loadConfig are all generated from this. */
export const CONFIG_DEFS: ConfigDef[] = [
  {
    ...base, key: "nodeEnv", env: "NODE_ENV", flags: ["--mode"], type: "enum",
    schema: z.enum(["development", "production", "test"]), expect: "development, production or test",
    default: (c) => (c.compiled ? "production" : "development"), defaultHint: "production when compiled, else development",
    description: "Runtime mode.",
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
    ...base, key: "dataDir", env: "DATA_DIR", flags: ["-d", "--data-dir"], type: "string",
    schema: z.string().min(1), expect: "non-empty path",
    default: (c) => resolve(c.compiled ? c.execDir : c.cwd, "data"), defaultHint: "./data next to the executable (compiled) or in the cwd",
    normalize: toAbsolute, description: "Directory for assets and, later, the database.",
  },
  {
    ...base, key: "assetsDir", env: "ASSETS_DIR", flags: ["--assets-dir"], type: "string",
    schema: z.string().min(1), expect: "non-empty path", default: (_c, r) => resolve(r.dataDir ?? ".", "assets"),
    defaultHint: "$DATA_DIR/assets", normalize: toAbsolute, description: "Where model and runtime files live.",
  },
  {
    ...base, key: "modelBaseUrls", env: "MODEL_BASE_URL", flags: ["--model-base-url"], type: "list",
    schema: z.string().transform(csv).pipe(z.array(z.string().refine(isUrl)).min(1)), expect: "comma-separated list of URLs",
    default: () => [DEFAULT_ASSET_BASE_URL], description: "Asset mirrors, tried in order.",
  },
  {
    ...base, key: "assetsAutoDownload", env: "ASSETS_AUTO_DOWNLOAD", flags: ["--auto-download"], type: "boolean",
    schema: z.stringbool(), expect: "boolean", default: () => true, description: "Download missing assets on serve.",
  },
  {
    ...base, key: "ttsWorkers", env: "TTS_WORKERS", flags: ["--tts-workers"], type: "integer",
    schema: int(1, 64), expect: "integer 1-64", default: () => 1, description: "Synthesis worker threads.",
  },
  {
    ...base, key: "ttsThreads", env: "TTS_THREADS", flags: ["--tts-threads"], type: "integer",
    schema: int(1, 64), expect: "integer 1-64", default: () => 2, description: "ONNX intra-op threads per worker.",
  },
  {
    ...base, key: "ttsDefaultSteps", env: "TTS_DEFAULT_STEPS", flags: ["--tts-steps"], type: "integer",
    schema: int(STEPS_LIMITS[0], STEPS_LIMITS[1]), expect: `integer ${STEPS_LIMITS.join("-")}`, default: () => 8, description: "Default diffusion steps.",
  },
  {
    ...base, key: "ttsQueueMax", env: "TTS_QUEUE_MAX", flags: ["--tts-queue-max"], type: "integer",
    schema: int(0, 10000), expect: "integer 0-10000", default: () => 16, description: "Max queued requests before answering 429 server_busy.",
  },
  {
    ...base, key: "ttsRequestTimeoutMs", env: "TTS_REQUEST_TIMEOUT_MS", flags: ["--tts-timeout-ms"], type: "integer",
    schema: int(1000, 3_600_000), expect: "integer 1000-3600000", default: () => 120_000, description: "Per-request synthesis timeout.",
  },
  {
    ...base, key: "ttsApiKeys", env: "TTS_API_KEYS", flags: ["--tts-api-keys"], type: "list", secret: true,
    schema: z.string().transform(csv), expect: "comma-separated list", default: () => [],
    description: "Accepted Bearer keys. Empty means loopback-only access.",
  },
  {
    ...base, key: "defaultTtsLang", env: "DEFAULT_TTS_LANG", flags: ["--default-lang"], type: "string",
    schema: z.string().regex(/^[a-z]{2}(-[A-Za-z]{2})?$/), expect: "language code such as id or en", default: () => "id",
    description: "Language used when a request omits one.",
  },
  {
    ...base, key: "ttsVoiceAliases", env: "TTS_VOICE_ALIASES", flags: ["--voice-aliases"], type: "map",
    schema: z.string().transform(parseAliases).pipe(z.record(z.string().min(1), z.string().min(1))),
    expect: 'JSON object or "alloy=F1,echo=M1" pairs', default: () => ({ ...DEFAULT_VOICE_ALIASES }),
    description: "OpenAI voice name to native voice mapping.",
  },
  {
    ...base, key: "logLevel", env: "LOG_LEVEL", flags: ["--log-level"], type: "enum", restartRequired: false,
    schema: z.enum(["trace", "debug", "info", "warn", "error", "silent"]), expect: "trace, debug, info, warn, error or silent",
    default: () => "info", description: "Log verbosity.",
  },
  {
    ...base, key: "logFormat", env: "LOG_FORMAT", flags: ["--log-format"], type: "enum",
    schema: z.enum(["pretty", "json"]), expect: "pretty or json", default: (c) => (c.isTTY ? "pretty" : "json"),
    defaultHint: "pretty on a TTY, else json", description: "Log output format.",
  },
  {
    ...base, key: "baseUrl", env: "BASE_URL", flags: ["--base-url"], type: "string",
    schema: z.string().refine(isUrl), expect: "absolute URL", default: () => undefined, description: "Public URL of this server.",
  },
  {
    ...base, key: "trustProxy", env: "TRUST_PROXY", flags: ["--trust-proxy"], type: "boolean",
    schema: z.stringbool(), expect: "boolean", default: () => false,
    description: "Trust X-Forwarded-* and CF-Connecting-IP (behind nginx, Caddy, Cloudflare).",
  },
  {
    ...base, key: "idleTimeoutSec", env: "HTTP_IDLE_TIMEOUT_SEC", flags: ["--idle-timeout"], type: "integer",
    schema: int(0, 255), expect: "integer 0-255 (0 = never)", default: () => 255,
    // Bun's own default is 10 and Elysia sets 30. A streamed body is cut when no byte moves for this long: a gap between chunks while other requests hold the worker, or a client that stops reading. 255 is Bun's maximum and exceeds the per-chunk synthesis timeout (120 s).
    description: "Seconds without any byte moving before a connection is closed. This also cuts a response stream mid-body (the client sees a truncated 200).",
  },
];
