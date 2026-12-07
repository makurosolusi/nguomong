import { useQuery } from "@tanstack/react-query";
import { hasRole } from "../../../shared/roles";
import type { SessionUser } from "../../../shared/session.schema";
import { adminApi } from "../../features/admin/lib/admin-api";

const REFRESH_MS = 60_000;

/** Nav badges for the signed-in user: accounts waiting for approval on Admin > Users (admins only; shares the admin stats cache). */
export function usePendingBadges(user: Pick<SessionUser, "role" | "approvalStatus">): Record<string, number> {
  const enabled = user.approvalStatus !== "pending" && hasRole(user.role, "admin");
  const { data } = useQuery({ queryKey: ["admin", "stats"], queryFn: adminApi.stats, enabled, refetchInterval: REFRESH_MS });
  return enabled && data ? { "admin-users": data.pendingCount } : {};
}
