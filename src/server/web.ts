import spa from "../client/index.html";

/**
 * Client route prefixes served as the SPA shell (PLAN/phase-2-design.md §4). Add a prefix here when a new
 * top-level client route is added. A catch-all `/*` is not possible: it would hide `/api` and `/v1`.
 */
export const SPA_PREFIXES = [
  "/login", "/register", "/forgot-password", "/reset-password",
  "/setup",
  "/app", "/playground", "/profile",
  "/admin", "/dev",
  "/403", "/500",
] as const;

/**
 * SPA routes for `Bun.serve` (single origin, no Vite). They go in through Elysia's `serve.routes` because
 * Elysia only forwards HTML bundles registered as static routes, and it disables those as soon as the app
 * has an `onRequest` hook (createApp has one). Static routes bypass Elysia hooks, so page access is checked
 * by client loaders (`GET /api/session`) and all data stays guarded on the server.
 * `/setup` exists only while the instance is unclaimed (D22); `main.ts` drops it at boot and at claim time with `server.reload`.
 * `/` serves the shell too: the client sends the visitor to the role's default page or `/login`.
 * Deeper client routes return the shell; Bun serves the bundled JS/CSS itself under `/_bun/*`.
 */
export const webRoutes = (opts: { setup: boolean }) => ({
  "/": spa,
  ...Object.fromEntries(
    SPA_PREFIXES.filter((p) => opts.setup || p !== "/setup").flatMap((p) => [[p, spa], [`${p}/*`, spa]]),
  ),
});

/** Every SPA route, `/setup` included (the unclaimed instance). After the claim `/setup` is dropped (D22): `webRoutes({ setup: false })`. */
export const WEB_ROUTES = webRoutes({ setup: true });
