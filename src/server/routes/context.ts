import type { AppConfig } from "../config";
import { resolvePrincipal, type AuthLookup, type Principal } from "../auth/principal";
import { clientIp } from "../http/auth";
import type { RateLimiter } from "../http/rate-limit";
import type { Logger } from "../logger";
import type { ServiceState } from "../tts/service/state";
import type { UsageBuffer } from "../usage";

export type ApiConfig = Pick<
  AppConfig,
  "ttsApiKeys" | "nodeEnv" | "trustProxy" | "ttsVoiceAliases" | "defaultTtsLang" | "ttsDefaultSteps"
>;

/** Per-request facts the app hooks record so the access log line can carry them. */
export interface RequestMeta {
  id: string;
  startedAt: number;
  /** Extra fields for the access log line (never the input text). */
  fields: Record<string, unknown>;
}

/** Sign-in options the login/register pages need before anyone is signed in; never secrets. */
export interface PublicAuthFlags {
  google: boolean;
  signupDisabled: boolean;
  /** Effective public base URL (what Google redirects to); lets a page opened on 127.0.0.1 move to it. */
  baseUrl?: string;
}

export interface ApiContext {
  config: ApiConfig;
  state: ServiceState;
  logger: Logger;
  limiter: RateLimiter;
  /** Socket peer address of the request. */
  socketIp(req: Request): string | undefined;
  meta(req: Request): RequestMeta;
  /** User keys and sessions (better-auth); absent until the wire step sets it, and then only config keys and development loopback authenticate. */
  auth?: AuthLookup;
  /** Batched usage counters; absent = usage is not recorded. */
  usage?: UsageBuffer;
  /** Public sign-in options for /api/meta; absent = Google off, sign-up open. */
  authFlags?: (req: Request) => PublicAuthFlags;
}

export const ipOf = (req: Request, ctx: ApiContext): string | undefined => clientIp(req, ctx.socketIp(req), ctx.config.trustProxy);

/** Per-IP limit (counted before auth so failed guesses are throttled) + auth + per-subject limit. User keys are limited by the plugin. Throws ApiError. */
export async function guard(req: Request, ctx: ApiContext): Promise<Principal> {
  ctx.limiter.check([`ip:${ipOf(req, ctx) ?? "unknown"}`]);
  const principal = await resolvePrincipal(req, ctx);
  if (principal.kind === "config" || principal.kind === "session") ctx.limiter.check([principal.subject]);
  return principal;
}
