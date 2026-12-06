import { REDIRECT_PARAM, safeRedirect } from "../../routes/access";

/** Where to go after signing in: the `redirect` query value when it is a same-origin path, else "/" (which routes to the role's home). */
export function afterAuthTarget(search: string): string {
  return safeRedirect(new URLSearchParams(search).get(REDIRECT_PARAM)) ?? "/";
}

/** Appends the (safe) redirect to an auth page link so it survives login <-> register hops. */
export function withRedirect(path: string, search: string): string {
  const next = safeRedirect(new URLSearchParams(search).get(REDIRECT_PARAM));
  return next ? `${path}?${REDIRECT_PARAM}=${encodeURIComponent(next)}` : path;
}
