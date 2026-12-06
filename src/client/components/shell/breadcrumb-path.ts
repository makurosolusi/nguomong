export interface Crumb {
  to: string;
  /** i18n key inside the `shell` namespace, or null when `text` is a raw path segment (an id). */
  labelKey: string | null;
  text: string;
}

const CRUMB_KEYS: Record<string, string> = {
  "/app": "crumb.app",
  "/app/keys": "crumb.keys",
  "/playground": "crumb.playground",
  "/profile": "crumb.profile",
  "/admin": "crumb.admin",
  "/admin/users": "crumb.users",
  "/admin/usage": "crumb.usage",
  "/dev": "crumb.dev",
  "/dev/users": "crumb.rolesUsers",
  "/dev/settings": "crumb.settings",
  "/dev/audit-log": "crumb.auditLog",
  "/dev/logs": "crumb.logs",
};

/** One crumb per path prefix; unknown segments (record ids) keep their raw text. */
export function breadcrumbsFor(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter(Boolean);
  return segments.map((segment, i) => {
    const to = `/${segments.slice(0, i + 1).join("/")}`;
    return { to, labelKey: CRUMB_KEYS[to] ?? null, text: safeDecode(segment) };
  });
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // malformed %-escape in the URL: show it as typed
  }
}
