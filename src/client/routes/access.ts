import { hasRole, ROLE_DEFAULT_PAGE, type Role } from "../../shared/roles";
import type { Session } from "../../shared/session.schema";

/** What a route area demands: anyone, signed-out only, the setup wizard, or a signed-in user of at least `min`. */
export type AccessRule = { kind: "any" } | { kind: "public" } | { kind: "setup" } | { kind: "auth"; min: Role };

export type Decision = { type: "allow" } | { type: "redirect"; to: string } | { type: "notFound" };

export const LOGIN_PATH = "/login";
export const SETUP_PATH = "/setup";
export const FORBIDDEN_PATH = "/403";
export const REDIRECT_PARAM = "redirect";
/** The only signed-in page an account waiting for approval may open. */
export const PENDING_PATH = "/profile";

const allow: Decision = { type: "allow" };
const to = (path: string): Decision => ({ type: "redirect", to: path });

/** Accepts only same-origin relative paths ("/app?x=1"); anything that could leave the origin yields null. */
export function safeRedirect(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  // Backslashes and control characters are normalised by browsers into "//" or a scheme.
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  return raw;
}

/** `/login?redirect=<path>` for a signed-out visitor; the target is dropped when unsafe. */
export function loginUrl(target: string): string {
  const safe = safeRedirect(target);
  return safe ? `${LOGIN_PATH}?${REDIRECT_PARAM}=${encodeURIComponent(safe)}` : LOGIN_PATH;
}

/** `/profile?redirect=<target>`: where a pending account lands, remembering where it wanted to go (dropped when unsafe or already /profile). */
export function pendingUrl(target: string | null | undefined): string {
  const safe = safeRedirect(target);
  return safe && !isPendingPath(safe) ? `${PENDING_PATH}?${REDIRECT_PARAM}=${encodeURIComponent(safe)}` : PENDING_PATH;
}

const isPendingPath = (p: string) => p === PENDING_PATH || p.startsWith(`${PENDING_PATH}/`) || p.startsWith(`${PENDING_PATH}?`);
const isSetupPath = (p: string) => p === SETUP_PATH || p.startsWith(`${SETUP_PATH}/`);

/**
 * Decides whether `session` may see `pathname` (plus `search`) under `rule`.
 * Order: unclaimed instance -> /setup, "/" -> role home, then the area rule.
 */
export function decideAccess(session: Session, pathname: string, search: string, rule: AccessRule): Decision {
  const { user, instance } = session;
  if (instance !== "claimed") return isSetupPath(pathname) ? allow : to(SETUP_PATH);
  if (isSetupPath(pathname)) return { type: "notFound" }; // the server stops serving /setup after the claim; the SPA shows the same 404
  const pending = user?.approvalStatus === "pending";
  if (pathname === "/") return to(user ? (pending ? PENDING_PATH : ROLE_DEFAULT_PAGE[user.role]) : LOGIN_PATH);
  switch (rule.kind) {
    case "any":
    case "setup":
      return allow;
    case "public": {
      if (!user) return allow;
      const next = safeRedirect(new URLSearchParams(search).get(REDIRECT_PARAM));
      if (pending) return to(pendingUrl(next));
      return to(next ?? ROLE_DEFAULT_PAGE[user.role]);
    }
    case "auth":
      if (!user) return to(loginUrl(pathname + search));
      if (pending) return isPendingPath(pathname) ? allow : to(pendingUrl(pathname + search));
      return hasRole(user.role, rule.min) ? allow : to(FORBIDDEN_PATH);
  }
}
