import { Elysia, type AnyElysia } from "elysia";
import { ApiError, errorResponse, internalError } from "./http/errors";
import { RateLimiter } from "./http/rate-limit";
import type { Logger } from "./logger";
import { registerOps } from "./routes/ops.route";
import { registerV1 } from "./routes/v1.route";
import { WEB_ROUTES } from "./web";
import type { ApiConfig, ApiContext, RequestMeta } from "./routes/context";
import type { ServiceState } from "./tts/service/state";

export interface AppDeps {
  config: ApiConfig;
  state: ServiceState;
  logger: Logger;
  limiter?: RateLimiter;
  /** Socket peer address; defaults to Bun's `server.requestIP`. Tests inject it (no socket under `app.handle`). */
  socketIp?: (req: Request) => string | undefined;
}

const QUIET_PATHS = new Set(["/api/health", "/api/ready"]);
const SAFE_REQUEST_ID = /^[\w.-]{1,64}$/;

/** HTTP app: OpenAI-compatible API, ops endpoints, request id + one access-log line per request. */
export function createApp(deps: AppDeps): AnyElysia {
  const metas = new WeakMap<Request, RequestMeta>();
  const app: AnyElysia = new Elysia({ serve: { routes: WEB_ROUTES } });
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
    config: deps.config, state: deps.state, logger: deps.logger, limiter, meta,
    socketIp: deps.socketIp ?? ((req) => app.server?.requestIP(req)?.address),
  };

  const finish = (req: Request, res: Response): Response => {
    const m = meta(req);
    if (!res.headers.has("x-request-id")) res.headers.set("X-Request-Id", m.id);
    const level = QUIET_PATHS.has(new URL(req.url).pathname) ? "debug" : "info";
    deps.logger[level]("request", {
      requestId: m.id, method: req.method, path: new URL(req.url).pathname, status: res.status,
      ms: Math.round(performance.now() - m.startedAt), ...m.fields,
    });
    return res;
  };

  app
    .onRequest(({ request }) => void meta(request))
    .onAfterHandle(({ request, response }) => (response instanceof Response ? finish(request, response) : undefined))
    .onError(({ request, error, code }) => {
      if (error instanceof ApiError) return finish(request, errorResponse(error));
      if (code === "NOT_FOUND") return finish(request, errorResponse(new ApiError(404, "invalid_request_error", "not_found", "Route not found.")));
      if (code === "PARSE" || code === "VALIDATION") return finish(request, errorResponse(ApiError.invalid("Malformed request.")));
      deps.logger.error("unhandled error", { requestId: meta(request).id, path: new URL(request.url).pathname, error: error instanceof Error ? error.message : String(error) });
      return finish(request, internalError());
    });

  registerV1(app, ctx);
  registerOps(app, ctx);
  return app;
}
