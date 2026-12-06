import { resolve } from "node:path";
import { z } from "zod";
import { STEPS_LIMITS } from "../../shared/tts.schema";
import { DEFAULT_ASSET_BASE_URL } from "../assets/defaults";
import { base, csv, int, isUrl, toAbsolute, type ConfigDef } from "./schema";

export const DEFAULT_VOICE_ALIASES: Record<string, string> = {
  alloy: "F1", echo: "M1", fable: "M2", onyx: "M3", nova: "F2", shimmer: "F3",
  ash: "M4", coral: "F4", sage: "F5", ballad: "M5", verse: "M1",
};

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

/** Speech engine and model assets. */
export const TTS_DEFS: ConfigDef[] = [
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
];
