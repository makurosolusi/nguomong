import type { AppConfig } from "../config";
import { authenticate, clientIp, type Principal } from "../http/auth";
import type { RateLimiter } from "../http/rate-limit";
import type { Logger } from "../logger";
import type { ServiceState } from "../tts/service/state";

export type ApiConfig = Pick<
  AppConfig,
  "ttsApiKeys" | "trustProxy" | "ttsVoiceAliases" | "defaultTtsLang" | "ttsDefaultSteps"
>;

/** Per-request facts the app hooks record so the access log line can carry them. */
export interface RequestMeta {
  id: string;
  startedAt: number;
  /** Extra fields for the access log line (never the input text). */
  fields: Record<string, unknown>;
}

export interface ApiContext {
  config: ApiConfig;
  state: ServiceState;
  logger: Logger;
  limiter: RateLimiter;
  /** Socket peer address of the request. */
  socketIp(req: Request): string | undefined;
  meta(req: Request): RequestMeta;
}

export const ipOf = (req: Request, ctx: ApiContext): string | undefined => clientIp(req, ctx.socketIp(req), ctx.config.trustProxy);

/** Rate limit (per IP, counted before auth so failed guesses are throttled) + auth + per-key limit. Throws ApiError. */
export function guard(req: Request, ctx: ApiContext): Principal {
  ctx.limiter.check([`ip:${ipOf(req, ctx) ?? "unknown"}`]);
  const principal = authenticate(req, ctx.socketIp(req), ctx.config);
  if (principal.keyId) ctx.limiter.check([principal.keyId]);
  return principal;
}
