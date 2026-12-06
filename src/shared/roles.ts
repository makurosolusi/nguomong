/** Account roles, lowest to highest privilege. The order of this array defines `hasRole`. */
export const ROLES = ["user", "admin", "super_admin"] as const;
export type Role = (typeof ROLES)[number];

/** UI labels. The top role is shown as "Developer" everywhere in the UI; the API keeps `super_admin`. */
export const ROLE_LABELS: Record<Role, string> = { user: "User", admin: "Admin", super_admin: "Developer" };

/** Where `/` and a plain login send a signed-in user: everyone starts in the app, admins reach their area from the nav. */
export const ROLE_DEFAULT_PAGE: Record<Role, string> = { user: "/app", admin: "/app", super_admin: "/app" };

export function isRole(value: unknown): value is Role {
  return ROLES.some((r) => r === value);
}

/** True when `role` is at least `min`. A missing or unknown role (signed out) never passes. */
export function hasRole(role: string | null | undefined, min: Role): boolean {
  return isRole(role) && ROLES.indexOf(role) >= ROLES.indexOf(min);
}
