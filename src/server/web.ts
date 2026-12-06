import playground from "../client/index.html";

/**
 * Playground SPA routes for `Bun.serve` (single origin, no Vite). They go in through Elysia's
 * `serve.routes` because Elysia only forwards HTML bundles registered as static routes, and it
 * disables those as soon as the app has an `onRequest` hook (createApp has one).
 * `/` redirects to `/playground`; deeper client routes return the SPA shell; Bun serves the
 * bundled JS/CSS itself under `/_bun/*`.
 */
export const WEB_ROUTES = {
  "/": new Response(null, { status: 302, headers: { Location: "/playground" } }),
  "/playground": playground,
  "/playground/*": playground,
};
