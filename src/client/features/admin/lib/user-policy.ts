import { hasRole, type Role } from "../../../../shared/roles";

export interface PolicyActor { id: string; role: Role }
export interface PolicyTarget { id: string; role: Role; banned: boolean }
export type RowAction = "ban" | "unban" | "delete";
/** Why an action is unavailable; the UI maps it to a tooltip. */
export type DenyReason = "self" | "elevated" | "alreadyBanned" | "notBanned";
export type Verdict = { allowed: true } | { allowed: false; reason: DenyReason };

/** Client mirror of the server's `canManage` (src/server/guards/policy.ts); the server stays the authority. */
export function canManageAccount(actor: PolicyActor, target: Pick<PolicyTarget, "id" | "role">): boolean {
  if (!hasRole(actor.role, "admin") || actor.id === target.id) return false;
  return target.role === "user" || actor.role === "super_admin";
}

/** What one row's actions may do for this actor: allowed, or the reason it is disabled. */
export function rowVerdicts(actor: PolicyActor, target: PolicyTarget): Record<RowAction, Verdict> {
  const policy: DenyReason | null = actor.id === target.id ? "self" : canManageAccount(actor, target) ? null : "elevated";
  const gate = (state: DenyReason | null): Verdict => {
    const reason = policy ?? state;
    return reason ? { allowed: false, reason } : { allowed: true };
  };
  return { ban: gate(target.banned ? "alreadyBanned" : null), unban: gate(target.banned ? null : "notBanned"), delete: gate(null) };
}

/** Only a super_admin may pick the role of a new account. */
export const canChooseRole = (actor: Role): boolean => actor === "super_admin";
