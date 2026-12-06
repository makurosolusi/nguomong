import { treaty } from "@elysiajs/eden";
import { QueryClient } from "@tanstack/react-query";
import type { Api } from "../../server/api";

/** Eden Treaty client for the server's `/api/*` routes. `fetcher` lets tests intercept requests. */
export function createApiClient(origin: string, fetcher?: typeof fetch) {
  return treaty<Api>(origin, fetcher ? { fetcher } : undefined);
}

/** Same-origin client (the SPA is served by the API server; cookies travel by default). */
export const api = createApiClient(typeof location === "undefined" ? "http://localhost" : location.origin);

/** TanStack Query cache settings. No retries: a 401/403/404 should reach the route loader at once. */
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 } } });
}
export const queryClient = createQueryClient();
