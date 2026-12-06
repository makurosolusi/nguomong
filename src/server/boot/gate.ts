import type { RequestGate } from "../app";
import type { AppDb } from "../db";
import { authenticate } from "../http/auth";
import { ApiError, errorResponse } from "../http/errors";
import { isClaimed } from "../setup/instance.service";

export const INSTANCE_NOT_CLAIMED = "INSTANCE_NOT_CLAIMED";
/** API paths that work before the claim. `/api/auth/*` is filtered again by the claim port; `/api/setup/*` is the claim flow itself. */
const OPEN_BEFORE_CLAIM = /^\/api\/(health|ready|session)$|^\/api\/(setup|auth)(\/|$)/;
const SETUP_API = /^\/api\/setup(\/|$)/;

/**
 * Instance-claim gate (PLAN/phase-2-design.md §3). Before the claim every API route answers 503 `INSTANCE_NOT_CLAIMED`
 * except the open list above and `/v1` with a config key (D17); after it `/api/setup/*` is gone (404).
 * `onClaimed` fires once, on the first request that sees the claim. Only `/api` and `/v1` are judged: SPA pages are static routes that never reach this hook.
 */
export function instanceGate(db: AppDb, onClaimed?: () => void): RequestGate {
  let claimed = false; // a claim is never undone, so remember it and skip the query
  return (req, ctx) => {
    const path = new URL(req.url).pathname;
    const isApi = path === "/api" || path.startsWith("/api/");
    const isV1 = path.startsWith("/v1/");
    if (!isApi && !isV1) return undefined;
    if (!claimed && isClaimed(db)) {
      claimed = true;
      onClaimed?.(); // first request after the claim (D22: drop the /setup page)
    }
    if (claimed) return SETUP_API.test(path) ? errorResponse(new ApiError(404, "invalid_request_error", "not_found", "Route not found.")) : undefined;
    if (isApi && OPEN_BEFORE_CLAIM.test(path)) return undefined;
    if (isV1 && ctx.config.ttsApiKeys.length > 0) {
      try {
        authenticate(req, ctx.socketIp(req), ctx.config); // constant-time compare over the configured keys
        return undefined;
      } catch (e) {
        if (!(e instanceof ApiError)) throw e; // a wrong key falls through to the 503 below
      }
    }
    return errorResponse(new ApiError(503, "server_error", INSTANCE_NOT_CLAIMED, "This instance has not been claimed yet. Open the setup page to claim it.", null, { "Retry-After": "30" }));
  };
}
