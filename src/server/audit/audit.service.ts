import { aliasedTable, and, desc, eq, lt, type SQL } from "drizzle-orm";
import type { AppDb } from "../db";
import { auditLog, user } from "../db/schema";

export type AuditAction =
  | "instance.claimed"
  | "user.create" | "user.password_reset"
  | "user.role_change" | "user.ban" | "user.unban" | "user.delete"
  | "user.approve" | "user.reject"
  | "user.impersonate_start" | "user.impersonate_stop"
  | "settings.update" | "settings.unset"
  | "secret.rotate"
  | "apikey.create" | "apikey.revoke";

export interface AuditEntry {
  action: AuditAction;
  actorUserId?: string | null;
  targetType?: string;
  targetId?: string;
  ip?: string;
  userAgent?: string;
  /** Free-form details. Never put secret values here. */
  data?: Record<string, unknown>;
}

export interface AuditRow {
  id: number;
  createdAt: Date;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
  userAgent: string | null;
  data: unknown;
  /** Joined from `user`; both null when the actor is gone (or there was none). */
  actorName: string | null;
  actorEmail: string | null;
  /** Only filled when the target is a user that still exists. */
  targetName: string | null;
  targetEmail: string | null;
}

export const AUDIT_MAX_LIMIT = 100;
const AUDIT_DEFAULT_LIMIT = 50;

/** Append one audit row. Pass a transaction as `db` to make it atomic with the change it records. */
export function audit(db: Pick<AppDb, "insert">, e: AuditEntry): void {
  db.insert(auditLog).values({
    action: e.action,
    actorUserId: e.actorUserId ?? null,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    ip: e.ip ?? null,
    userAgent: e.userAgent ?? null,
    dataJson: e.data === undefined ? null : JSON.stringify(e.data),
  }).run();
}

/** Newest-first page; pass `nextCursor` back as `cursor` for the next page (keyset on id, stable across inserts). */
export function listAudit(
  db: AppDb,
  q: { cursor?: number; limit?: number; action?: AuditAction; actorUserId?: string } = {},
): { items: AuditRow[]; nextCursor: number | null } {
  const limit = Math.min(Math.max(Math.trunc(q.limit ?? AUDIT_DEFAULT_LIMIT) || AUDIT_DEFAULT_LIMIT, 1), AUDIT_MAX_LIMIT);
  const where: SQL[] = [];
  if (q.cursor !== undefined) where.push(lt(auditLog.id, q.cursor));
  if (q.action) where.push(eq(auditLog.action, q.action));
  if (q.actorUserId) where.push(eq(auditLog.actorUserId, q.actorUserId));
  const actor = aliasedTable(user, "actor");
  const target = aliasedTable(user, "target");
  // One query: LEFT JOINs keep rows whose user was deleted (the names come back null).
  const rows = db.select({
    log: auditLog, actorName: actor.name, actorEmail: actor.email, targetName: target.name, targetEmail: target.email,
  }).from(auditLog)
    .leftJoin(actor, eq(auditLog.actorUserId, actor.id))
    .leftJoin(target, and(eq(auditLog.targetType, "user"), eq(auditLog.targetId, target.id)))
    .where(and(...where)).orderBy(desc(auditLog.id)).limit(limit + 1).all();
  const page = rows.slice(0, limit);
  return {
    items: page.map(({ log: { dataJson, ...r }, ...names }) => ({ ...r, ...names, data: dataJson ? JSON.parse(dataJson) : null })),
    nextCursor: rows.length > limit ? (page.at(-1)?.log.id ?? null) : null,
  };
}
