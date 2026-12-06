import type { Elysia } from "elysia";
import playground from "../client/index.html";

/**
 * Serves the playground SPA from Bun's HTML-import bundler (single origin, no Vite).
 * `/` redirects to `/playground`; `/playground` and any deeper client route return the SPA shell.
 * Bun serves the bundled JS/CSS itself under `/_bun/*` once the HTML import is routed.
 */
export function mountWeb(app: Elysia): Elysia {
  const page = playground as unknown as () => Response;
  return app
    .get("/", ({ redirect }) => redirect("/playground"))
    .get("/playground", page)
    .get("/playground/*", page) as unknown as Elysia;
}
