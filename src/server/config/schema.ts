import { resolve } from "node:path";
import { z } from "zod";

/** Resolved runtime configuration. Every key has a matching entry in `CONFIG_DEFS`. */
export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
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
  /** `"cloudflare"` also honours CF-Connecting-IP; plain `true` trusts only the rightmost X-Forwarded-For hop. */
  trustProxy: boolean | "cloudflare";
  idleTimeoutSec: number;
  appName: string;
  defaultLocale: "en" | "id";
  betterAuthSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  corsOrigins: string[];
  trustedOrigins: string[];
  disableSignup: boolean;
  requireApproval: boolean;
  rateLimitEnabled: boolean;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  ownerEmail: string[];
  claimMode: "auto" | "owner-email" | "token" | "first-login";
  setupToken?: string;
  setupAdminEmail?: string;
  setupAdminPassword?: string;
  setupAdminName?: string;
  setupAppName?: string;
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
  /** Flags as written, e.g. ["-p", "--port"]. Empty when the key is env-only. Booleans also accept `--no-<long>`. */
  flags: string[];
  type: ConfigType;
  /** Validates the raw string (flags, env, env files and DB settings are all strings). */
  schema: z.ZodType;
  /** Human text for "expected …" in errors and help. */
  expect: string;
  default: (ctx: ConfigContext, resolved: Partial<AppConfig>) => unknown;
  /** Human text for a default that depends on context. */
  defaultHint?: string;
  secret: boolean;
  restartRequired: boolean;
  /** "boot" keys are needed before the DB opens, so DB settings never apply to them. */
  scope?: "boot";
  description: string;
  /** Post-validation fix-up, e.g. resolving a path against cwd. */
  normalize?: (value: unknown, ctx: ConfigContext) => unknown;
}

/** Invalid configuration. Exit code 78 (EX_CONFIG). */
export class ConfigError extends Error {
  readonly exitCode = 78 as const;
}

export const int = (min: number, max: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));
export const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
export const isUrl = (s: string) => URL.canParse(s);
export const toAbsolute = (v: unknown, ctx: ConfigContext) => resolve(ctx.cwd, String(v));
/** Defaults shared by most defs: not secret, needs a restart to apply. */
export const base = { secret: false, restartRequired: true } as const;
