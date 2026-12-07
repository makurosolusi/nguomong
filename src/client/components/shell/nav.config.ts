import { Activity, BarChart3, BookOpen, Code2, KeyRound, LayoutDashboard, ScrollText, Settings, ShieldCheck, Sparkles, UserRound, Users, type LucideIcon } from "lucide-react";
import type { ApprovalStatus } from "../../../shared/approval";
import { hasRole, type Role } from "../../../shared/roles";

export type NavGroupId = "workspace" | "admin" | "developer";

export interface NavItem {
  id: string;
  /** Route path, or the external URL when `external` is set. */
  to: string;
  /** i18n key inside the `shell` namespace. */
  labelKey: string;
  icon: LucideIcon;
  group: NavGroupId;
  /** Lowest role that sees this item. */
  minRole: Role;
  /** Opens outside the SPA (full page load). */
  external?: boolean;
}

export const API_DOCS_PATH = "/api/docs";

export const NAV_ITEMS: readonly NavItem[] = [
  { id: "app", to: "/app", labelKey: "nav.app", icon: LayoutDashboard, group: "workspace", minRole: "user" },
  { id: "playground", to: "/playground", labelKey: "nav.playground", icon: Sparkles, group: "workspace", minRole: "user" },
  { id: "keys", to: "/app/keys", labelKey: "nav.keys", icon: KeyRound, group: "workspace", minRole: "user" },
  { id: "profile", to: "/profile", labelKey: "nav.profile", icon: UserRound, group: "workspace", minRole: "user" },
  { id: "admin", to: "/admin", labelKey: "nav.adminOverview", icon: ShieldCheck, group: "admin", minRole: "admin" },
  { id: "admin-users", to: "/admin/users", labelKey: "nav.users", icon: Users, group: "admin", minRole: "admin" },
  { id: "admin-usage", to: "/admin/usage", labelKey: "nav.usage", icon: BarChart3, group: "admin", minRole: "admin" },
  { id: "dev", to: "/dev", labelKey: "nav.system", icon: Activity, group: "developer", minRole: "super_admin" },
  { id: "dev-users", to: "/dev/users", labelKey: "nav.rolesUsers", icon: Users, group: "developer", minRole: "super_admin" },
  { id: "dev-settings", to: "/dev/settings", labelKey: "nav.settings", icon: Settings, group: "developer", minRole: "super_admin" },
  { id: "dev-audit", to: "/dev/audit-log", labelKey: "nav.auditLog", icon: ScrollText, group: "developer", minRole: "super_admin" },
  { id: "dev-logs", to: "/dev/logs", labelKey: "nav.logs", icon: Code2, group: "developer", minRole: "super_admin" },
  { id: "dev-docs", to: API_DOCS_PATH, labelKey: "nav.apiDocs", icon: BookOpen, group: "developer", minRole: "super_admin", external: true },
];

export interface NavGroup {
  id: NavGroupId;
  /** i18n key inside the `shell` namespace. */
  labelKey: string;
  items: NavItem[];
}

const GROUPS: readonly { id: NavGroupId; labelKey: string }[] = [
  { id: "workspace", labelKey: "group.workspace" },
  { id: "admin", labelKey: "group.admin" },
  { id: "developer", labelKey: "group.developer" },
];

/** Id of the only nav item an account waiting for approval sees. */
const PENDING_NAV_ID = "profile";

/** The nav a role sees: every item whose `minRole` the role meets, in groups, empty groups dropped. A pending account sees Profile only. */
export function navFor(role: string | null | undefined, approvalStatus: ApprovalStatus = "approved"): NavGroup[] {
  const visible = (i: NavItem) => (approvalStatus === "pending" ? i.id === PENDING_NAV_ID : hasRole(role, i.minRole));
  return GROUPS.map((g) => ({ ...g, items: NAV_ITEMS.filter((i) => i.group === g.id && visible(i)) })).filter((g) => g.items.length > 0);
}

/** The id of the item matching `pathname`; the longest matching route wins so `/app/keys` does not also light `/app`. */
export function activeItemId(items: readonly NavItem[], pathname: string): string | null {
  let best: NavItem | null = null;
  for (const item of items) {
    if (item.external) continue;
    const hit = pathname === item.to || pathname.startsWith(`${item.to}/`);
    if (hit && (!best || item.to.length > best.to.length)) best = item;
  }
  return best?.id ?? null;
}
