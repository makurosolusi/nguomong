import type { RequestGate } from "../app";
import type { AppConfig } from "../config";
import { ApiError, errorResponse } from "../http/errors";

/** Cookie-authenticated API areas: a forged cross-site request must not mutate them. */
const PROTECTED = /^\/api\/(admin|dev|setup|session|me)(\/|$)/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const SAME_SITE_VALUES = new Set(["same-origin", "none"]);

const originOf = (url: string): string | null => {
  try {
    const o = new URL(url).origin;
    return o === "null" ? null : o;
  } catch {
    return null;
  }
};

/**
 * CSRF guard for the protected areas: non-GET requests must come from this origin or a trusted one
 * (`Origin`, else `Referer`, when present) and, when the browser sends `Sec-Fetch-Site`, from `same-origin` or `none`.
 * Clients that send none of these headers (curl, scripts) pass: they cannot ride a browser's cookies.
 */
export function csrfGuard(config: () => Pick<AppConfig, "baseUrl" | "trustedOrigins">): RequestGate {
  return (req) => {
    if (SAFE_METHODS.has(req.method) || !PROTECTED.test(new URL(req.url).pathname)) return undefined;
    const refuse = (why: string) => errorResponse(new ApiError(403, "invalid_request_error", "csrf_rejected", `Cross-site request refused (${why}).`));
    const site = req.headers.get("sec-fetch-site");
    if (site && !SAME_SITE_VALUES.has(site)) return refuse("sec-fetch-site");
    const source = req.headers.get("origin") ?? req.headers.get("referer");
    if (source === null) return undefined;
    const c = config();
    const allowed = new Set([originOf(req.url), c.baseUrl ? originOf(c.baseUrl) : null, ...c.trustedOrigins.map(originOf)]);
    const from = originOf(source);
    return from && allowed.has(from) ? undefined : refuse("origin");
  };
}
