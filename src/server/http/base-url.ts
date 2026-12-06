import type { AppConfig } from "../config";

/** Path Google redirects back to (better-auth's social callback). */
export const GOOGLE_CALLBACK_PATH = "/api/auth/callback/google";

const LOOPBACK_IPS = new Set(["127.0.0.1", "[::1]"]);

/** Google treats 127.0.0.1 and localhost as different hosts and clients register `localhost`, so loopback IPs are named `localhost`. */
export function canonicalOrigin(origin: string): string {
  const u = new URL(origin);
  if (LOOPBACK_IPS.has(u.hostname)) u.hostname = "localhost";
  return u.origin;
}

/** Origin the browser used; behind a trusted proxy that is X-Forwarded-Proto/Host, else the request URL. */
function requestOrigin(req: Request, trustProxy: AppConfig["trustProxy"]): string {
  const host = trustProxy ? req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() : undefined;
  if (host) {
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(req.url).protocol.slice(0, -1);
    try {
      return new URL(`${proto}://${host}`).origin;
    } catch {
      // malformed forwarded header: fall back to the request URL
    }
  }
  return new URL(req.url).origin;
}

/**
 * The public base URL: BASE_URL (setting or env), else the unclaimed wizard's draft, else the request origin with loopback IPs
 * mapped to localhost. Everything that shows or sends an OAuth redirect URI derives it from here.
 */
export function effectiveBaseUrl(cfg: Pick<AppConfig, "baseUrl" | "trustProxy">, req: Request, draftBaseUrl?: string | null): string {
  return (cfg.baseUrl ?? draftBaseUrl ?? canonicalOrigin(requestOrigin(req, cfg.trustProxy))).replace(/\/+$/, "");
}

export const googleRedirectUri = (baseUrl: string): string => `${baseUrl.replace(/\/+$/, "")}${GOOGLE_CALLBACK_PATH}`;

const WILDCARD_HOSTS = new Set(["0.0.0.0", "::", "[::]"]);

/** URL to print for a server bound to `host`: loopback and wildcard binds read as `localhost` (the host OAuth clients register). */
export function localUrl(host: string, port: number): string {
  const name = WILDCARD_HOSTS.has(host) || LOOPBACK_IPS.has(host) || host === "::1" ? "localhost" : host;
  return `http://${name}:${port}`;
}
