import { Elysia, type AnyElysia } from "elysia";
import type { AuthLookup } from "./auth/principal";
import type { AppConfig } from "./config";
import { ApiError, errorResponse, internalError } from "./http/errors";
import { RateLimiter } from "./http/rate-limit";
import type { Logger } from "./logger";
import { registerOps } from "./routes/ops.route";
import { registerV1 } from "./routes/v1.route";
import { WEB_ROUTES, type webRoutes } from "./web";
import type { ApiConfig, ApiContext, PublicAuthFlags, RequestMeta } from "./routes/context";
import type { ServiceState } from "./tts/service/state";
import type { UsageBuffer } from "./usage";

/** Mounts routes and hooks on the app. Plugins run in array order, before the built-in routes, so their hooks cover every route registered after them. */
export type AppPlugin = (app: AnyElysia, ctx: ApiContext) => AnyElysia | void;

/** Runs first on every request; return a Response to answer it (e.g. 503 while unclaimed), or nothing to continue. */
export type RequestGate = (req: Request, ctx: ApiContext) => Response | undefined | Promise<Response | undefined>;

export interface AppDeps {
  config: ApiConfig & Pick<AppConfig, "baseUrl">;
  /** Extension point: later tasks mount auth, guards and their routes here (wired in main.ts). */
  plugins?: AppPlugin[];
  /** Extension point: the instance-claim gate. */
  gate?: RequestGate;
  /** SPA static routes; defaults to all of them. `main.ts` passes the claimed set (no `/setup`). */
  routes?: ReturnType<typeof webRoutes>;
  state: ServiceState;
  logger: Logger;
  /** User-key and session lookup for `/v1`; without it only config keys and development loopback authenticate. */
  auth?: AuthLookup;
  /** Usage counters; without it usage is not recorded. */
  usage?: UsageBuffer;
  limiter?: RateLimiter;
  /** Public sign-in options for /api/meta, read per request so a settings change shows without a restart. */
  authFlags?: (req: Request) => PublicAuthFlags;
  /** Socket peer address; defaults to Bun's `server.requestIP`. Tests inject it (no socket under `app.handle`). */
  socketIp?: (req: Request) => string | undefined;
}

const QUIET_PATHS = new Set(["/api/health", "/api/ready"]);
/** Headers for API responses: JSON/audio only, so a locked-down CSP is safe. SPA pages are Bun static routes and carry none of these. */
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
const HSTS = "max-age=31536000; includeSubDomains";

const SAFE_REQUEST_ID = /^[\w.-]{1,64}$/;

/** HTTP app: OpenAI-compatible API, ops endpoints, request id + one access-log line per request. */
export function createApp(deps: AppDeps): AnyElysia {
  const metas = new WeakMap<Request, RequestMeta>();
  const app: AnyElysia = new Elysia({ serve: { routes: deps.routes ?? WEB_ROUTES } });
  const limiter = deps.limiter ?? new RateLimiter();

  const meta = (req: Request): RequestMeta => {
    let m = metas.get(req);
    if (!m) {
      const given = req.headers.get("x-request-id") ?? "";
      m = { id: SAFE_REQUEST_ID.test(given) ? given : crypto.randomUUID(), startedAt: performance.now(), fields: {} };
      metas.set(req, m);
    }
    return m;
  };
  const ctx: ApiContext = {
    config: deps.config, state: deps.state, logger: deps.logger, limiter, meta, auth: deps.auth, usage: deps.usage, authFlags: deps.authFlags,
    socketIp: deps.socketIp ?? ((req) => app.server?.requestIP(req)?.address),
  };

  const hsts = deps.config.baseUrl?.startsWith("https://") ?? false;
  const finish = (req: Request, res: Response): Response => {
    const m = meta(req);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
    if (hsts && !res.headers.has("Strict-Transport-Security")) res.headers.set("Strict-Transport-Security", HSTS);
    if (!res.headers.has("x-request-id")) res.headers.set("X-Request-Id", m.id);
    const level = QUIET_PATHS.has(new URL(req.url).pathname) ? "debug" : "info";
    deps.logger[level]("request", {
      requestId: m.id, method: req.method, path: new URL(req.url).pathname, status: res.status,
      ms: Math.round(performance.now() - m.startedAt), ...m.fields,
    });
    return res;
  };

  app
    .onRequest(async ({ request }) => {
      meta(request);
      const answer = await deps.gate?.(request, ctx);
      return answer ? finish(request, answer) : undefined;
    })
    .onAfterHandle(({ request, response }) => (response instanceof Response ? finish(request, response) : undefined))
    .onError(({ request, error, code }) => {
      if (error instanceof ApiError) return finish(request, errorResponse(error));
      if (code === "NOT_FOUND") return finish(request, errorResponse(new ApiError(404, "invalid_request_error", "not_found", "Route not found.")));
      if (code === "PARSE" || code === "VALIDATION") return finish(request, errorResponse(ApiError.invalid("Malformed request.")));
      deps.logger.error("unhandled error", { requestId: meta(request).id, path: new URL(request.url).pathname, error: error instanceof Error ? error.message : String(error) });
      return finish(request, internalError());
    });

  for (const plugin of deps.plugins ?? []) plugin(app, ctx);
  registerV1(app, ctx);
  registerOps(app, ctx);
  return app;
}
