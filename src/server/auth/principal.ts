import { authenticate, clientIp, isLocalRequest } from "../http/auth";
import { ApiError } from "../http/errors";
import type { ApiContext } from "../routes/context";
import { API_KEY_PREFIX } from "./auth.plugins";

/** What `/v1` needs from better-auth; the wire step adapts the auth holder to this (keeps principal.ts free of better-auth). */
export interface AuthLookup {
  /** `null` = unknown/expired/disabled key. `banned` = the key's owner is banned. */
  verifyApiKey(key: string): Promise<{ userId: string; keyId: string; banned?: boolean; pending?: boolean } | null | { error: "rate_limited"; retryAfterSec: number }>;
  sessionFromRequest(req: Request): Promise<{ userId: string; role: string; banned: boolean; pending?: boolean } | null>;
}

export type PrincipalKind = "config" | "key" | "session" | "loopback";

export interface Principal {
  kind: PrincipalKind;
  /** `config:<n>`, `key:<id>`, `session:<uid>` or `loopback`: the `api_usage_daily` subject and rate-limit id. */
  subject: string;
  userId: string | null;
  ip: string;
}

const bearerOf = (req: Request): string | undefined => /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();

/** Keyless access: development only (D16), no config keys, and a genuinely local request (no proxy headers). */
export function loopbackOpen(req: Request, ctx: ApiContext): boolean {
  return ctx.config.nodeEnv === "development" && ctx.config.ttsApiKeys.length === 0 && isLocalRequest(req, ctx.socketIp(req));
}

/** Browser same-origin call: fetch metadata says so and any Origin matches this host (CSRF guard for cookie auth). */
function sameOrigin(req: Request): boolean {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

/** Identifies the caller: config key, user key, same-origin session, development loopback. Throws ApiError (401/403/429). */
export async function resolvePrincipal(req: Request, ctx: ApiContext): Promise<Principal> {
  const ip = clientIp(req, ctx.socketIp(req), ctx.config.trustProxy) ?? "unknown";
  const token = bearerOf(req);

  if (token && ctx.config.ttsApiKeys.length > 0) {
    try {
      const { keyId } = authenticate(req, ctx.socketIp(req), ctx.config); // constant-time compare over every configured key
      return { kind: "config", subject: (keyId ?? "key:0").replace(/^key:/, "config:"), userId: null, ip };
    } catch (err) {
      if (!(err instanceof ApiError)) throw err; // not a config key: try the next method
    }
  }

  if (token?.startsWith(API_KEY_PREFIX)) {
    const found = await ctx.auth?.verifyApiKey(token);
    if (!found) throw ApiError.unauthorized("Incorrect API key provided.");
    if ("error" in found) throw ApiError.rateLimited(found.retryAfterSec);
    if (found.banned) throw ApiError.unauthorized("Incorrect API key provided."); // same message as an unknown key: do not reveal the ban
    if (found.pending) throw ApiError.accountPending();
    return { kind: "key", subject: `key:${found.keyId}`, userId: found.userId, ip };
  }

  if (ctx.auth && sameOrigin(req)) {
    const s = await ctx.auth.sessionFromRequest(req);
    if (s?.banned) throw new ApiError(403, "invalid_request_error", "account_banned", "This account is banned.");
    if (s?.pending) throw ApiError.accountPending();
    if (s) return { kind: "session", subject: `session:${s.userId}`, userId: s.userId, ip };
  }

  if (loopbackOpen(req, ctx)) return { kind: "loopback", subject: "loopback", userId: null, ip };
  throw ApiError.unauthorized(token ? "Incorrect API key provided." : "Missing bearer token. Send 'Authorization: Bearer <key>'.");
}
