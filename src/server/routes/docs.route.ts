import { openapi } from "@elysiajs/openapi";
import type { AnyElysia } from "elysia";
import { APP_NAME, APP_VERSION } from "../cli/help";
import { loopbackOpen } from "../auth/principal";
import { ApiError } from "../http/errors";
import type { AppPlugin } from "../app";

export const DOCS_PATH = "/api/docs";
/** Scalar loads its bundle from a CDN and runs inline scripts; the API-wide CSP would blank the page. */
const DOCS_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";

const inDocs = (req: Request): boolean => {
  const p = new URL(req.url).pathname;
  return p === DOCS_PATH || p.startsWith(`${DOCS_PATH}/`);
};

/** OpenAPI spec (`/api/docs/json`) and Scalar UI (`/api/docs`) for signed-in users (or keyless loopback in development). */
export const docsRoute: AppPlugin = (app: AnyElysia, ctx) => {
  app
    .onRequest(async ({ request }) => {
      if (!inDocs(request)) return;
      if (loopbackOpen(request, ctx)) return;
      const s = await ctx.auth?.sessionFromRequest(request);
      if (s?.pending) throw ApiError.accountPending();
      if (s) return;
      throw ApiError.unauthorized("Sign in to read the API docs.");
    })
    .onAfterHandle(({ request, set }) => {
      if (inDocs(request)) set.headers["content-security-policy"] = DOCS_CSP;
    })
    .use(openapi({
      path: DOCS_PATH, specPath: `${DOCS_PATH}/json`, provider: "scalar",
      documentation: { info: { title: `${APP_NAME} API`, version: APP_VERSION } },
    }));
};
