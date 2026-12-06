import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "./errors";

export interface AuthConfig {
  ttsApiKeys: string[];
  trustProxy: boolean | "cloudflare";
}

const sha256 = (s: string) => createHash("sha256").update(s).digest();

/** Headers a reverse proxy or tunnel adds; any of them on a request means it did not come straight from a local client. */
const PROXY_HEADERS = ["forwarded", "x-forwarded-for", "cf-connecting-ip", "x-real-ip", "x-forwarded-host"] as const;

/**
 * Client address for rate limiting. Under TRUST_PROXY: the rightmost X-Forwarded-For hop (the one our trusted proxy appended;
 * earlier hops are client-controlled), else the socket peer. CF-Connecting-IP is client-spoofable unless Cloudflare strips it,
 * so it is honoured only when TRUST_PROXY=cloudflare.
 */
export function clientIp(req: Request, socketIp: string | undefined, trustProxy: boolean | "cloudflare"): string | undefined {
  if (trustProxy) {
    const cf = trustProxy === "cloudflare" ? req.headers.get("cf-connecting-ip")?.trim() : undefined;
    if (cf) return cf;
    const xff = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (xff) return xff;
  }
  return socketIp;
}

export function isLoopback(ip: string | undefined): boolean {
  if (!ip) return false;
  return ip === "::1" || ip === "localhost" || /^(::ffff:)?127\./.test(ip);
}

/** A same-host proxy or tunnel makes the socket peer loopback, so loopback also requires the absence of every proxy header. */
export function isLocalRequest(req: Request, socketIp: string | undefined): boolean {
  return isLoopback(socketIp) && !PROXY_HEADERS.some((h) => req.headers.has(h));
}

/** Index of the matching key (stable id for rate limiting), or -1. Compares every key: no early exit. */
function matchKey(token: string, keys: string[]): number {
  const t = sha256(token);
  let found = -1;
  keys.forEach((k, i) => {
    if (timingSafeEqual(t, sha256(k)) && found < 0) found = i;
  });
  return found;
}

export interface Principal {
  /** Rate-limit bucket id for the key (null when loopback-only mode). */
  keyId: string | null;
  ip: string;
}

/** Bearer-key auth. With no keys configured only loopback callers pass. Throws ApiError 401. */
export function authenticate(req: Request, socketIp: string | undefined, cfg: AuthConfig): Principal {
  const addr = clientIp(req, socketIp, cfg.trustProxy) ?? "unknown";
  if (cfg.ttsApiKeys.length === 0) {
    if (isLocalRequest(req, socketIp)) return { keyId: null, ip: addr };
    throw ApiError.unauthorized("No API key is configured on this server, so only local requests are accepted.");
  }
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) throw ApiError.unauthorized("Missing bearer token. Send 'Authorization: Bearer <key>'.");
  const idx = matchKey((m[1] as string).trim(), cfg.ttsApiKeys);
  if (idx < 0) throw ApiError.unauthorized("Incorrect API key provided.");
  return { keyId: `key:${idx}`, ip: addr };
}

/** Whether this caller would need to send a key (for /api/meta). */
export function authRequired(req: Request, socketIp: string | undefined, cfg: AuthConfig): boolean {
  return cfg.ttsApiKeys.length > 0 || !isLocalRequest(req, socketIp);
}

/** Warnings for a configuration that exposes the API without keys. */
export function authWarnings(cfg: AuthConfig & { host: string }): string[] {
  if (cfg.ttsApiKeys.length > 0) return [];
  const out: string[] = [];
  if (!isLoopback(cfg.host)) out.push(`TTS_API_KEYS is empty and HOST=${cfg.host} is not loopback: remote callers are refused (401). Set TTS_API_KEYS to serve them.`);
  if (cfg.trustProxy) out.push("TRUST_PROXY is on and TTS_API_KEYS is empty: proxied requests are refused; set TTS_API_KEYS.");
  return out;
}
