import { eq, sql } from "drizzle-orm";
import { hasRole, isRole, type Role } from "../../shared/roles";
import type { AppDb } from "../db";
import { user } from "../db/schema";
import { ApiError } from "../http/errors";

/** What an actor may do to another account. Role changes are `set_role` (T14's dev API). */
export type ManageAction = "ban" | "unban" | "delete" | "set_role";

export interface Subject {
  id: string;
  role: Role;
}

/** Stored role or `user` when the column is null/unknown (accounts created before roles existed). */
export const roleOrUser = (role: string | null | undefined): Role => (isRole(role) ? role : "user");

/**
 * Account-management policy. Admins manage `user` accounts only and never change roles;
 * super_admins manage everyone but themselves (ban/delete); only super_admins change roles.
 */
export function canManage(actor: Subject, target: Subject, action: ManageAction): boolean {
  if (action === "set_role") return actor.role === "super_admin";
  if (!hasRole(actor.role, "admin") || actor.id === target.id) return false;
  if (target.role === "user") return true;
  return actor.role === "super_admin";
}

/** Throws 403 `forbidden` unless `canManage`. */
export function assertCanManage(actor: Subject, target: Subject, action: ManageAction): void {
  if (!canManage(actor, target, action)) {
    throw new ApiError(403, "invalid_request_error", "forbidden", `You may not ${action.replace("_", " ")} this account.`);
  }
}

/** Throws 409 `last_super_admin` when `targetId` is the only super_admin (demoting, banning or deleting it would lock the instance). */
export function assertNotLastSuperAdmin(db: Pick<AppDb, "select">, targetId: string): void {
  const target = db.select({ role: user.role }).from(user).where(eq(user.id, targetId)).get();
  if (target?.role !== "super_admin") return;
  const n = db.select({ n: sql<number>`count(*)` }).from(user).where(eq(user.role, "super_admin")).get()?.n ?? 0;
  if (n <= 1) throw new ApiError(409, "invalid_request_error", "last_super_admin", "The last super_admin cannot be demoted, banned or deleted.");
}
