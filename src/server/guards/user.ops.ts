import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { hasRole, type Role } from "../../shared/roles";
import { audit, type AuditAction } from "../audit";
import type { AppDb } from "../db";
import { account, apikey, session, user } from "../db/schema";
import { ApiError } from "../http/errors";
import { assertNotLastSuperAdmin } from "./policy";

const DAY_MS = 86_400_000;
const CREDENTIAL_PROVIDER = "credential";

/** Who performs an account change; recorded on the audit row written in the same transaction. */
export interface Actor {
  userId: string | null;
  method: "api" | "cli";
  ip?: string;
  userAgent?: string;
}

function record(tx: Pick<AppDb, "insert">, by: Actor, action: AuditAction, targetId: string, data: Record<string, unknown> = {}): void {
  audit(tx, { action, actorUserId: by.userId, targetType: "user", targetId, ip: by.ip, userAgent: by.userAgent, data: { method: by.method, ...data } });
}

const notFound = () => new ApiError(404, "invalid_request_error", "user_not_found", "No such user.");

export function findUserByEmail(db: Pick<AppDb, "select">, email: string) {
  return db.select().from(user).where(eq(user.email, email.trim().toLowerCase())).get();
}

/** Creates a verified account with an email+password credential (same hash format as better-auth sign-up). */
export async function createUser(db: AppDb, by: Actor, input: { email: string; name: string; password: string; role: Role }) {
  const email = input.email.trim().toLowerCase();
  const password = await hashPassword(input.password);
  const id = crypto.randomUUID();
  return db.transaction((tx) => {
    if (findUserByEmail(tx, email)) throw new ApiError(409, "invalid_request_error", "email_taken", "An account with this email already exists.");
    tx.insert(user).values({ id, name: input.name, email, emailVerified: true, role: input.role, approvalStatus: "approved" }).run();
    tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: CREDENTIAL_PROVIDER, userId: id, password }).run();
    record(tx, by, "user.create", id, { role: input.role });
    return { id, email, name: input.name, role: input.role };
  });
}

/** Replaces (or adds) the credential password and signs the user out everywhere. */
export async function setUserPassword(db: AppDb, by: Actor, userId: string, password: string): Promise<void> {
  const hash = await hashPassword(password);
  db.transaction((tx) => {
    if (!tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).get()) throw notFound();
    const cond = and(eq(account.userId, userId), eq(account.providerId, CREDENTIAL_PROVIDER));
    if (tx.select({ id: account.id }).from(account).where(cond).get()) tx.update(account).set({ password: hash }).where(cond).run();
    else tx.insert(account).values({ id: crypto.randomUUID(), accountId: userId, providerId: CREDENTIAL_PROVIDER, userId, password: hash }).run();
    tx.delete(session).where(eq(session.userId, userId)).run();
    record(tx, by, "user.password_reset", userId);
  });
}

/** Changes the role; the last super_admin cannot be demoted. Callers check `canManage(.., "set_role")` first. */
export function setUserRole(db: AppDb, by: Actor, userId: string, role: Role): void {
  db.transaction((tx) => {
    const target = tx.select({ role: user.role }).from(user).where(eq(user.id, userId)).get();
    if (!target) throw notFound();
    if (role !== "super_admin") assertNotLastSuperAdmin(tx, userId);
    // An admin account is never held back by approval, so promoting a pending account approves it.
    const approve = hasRole(role, "admin") ? { approvalStatus: "approved", approvedAt: new Date(), approvedBy: by.userId } : {};
    tx.update(user).set({ role, ...approve }).where(eq(user.id, userId)).run();
    record(tx, by, "user.role_change", userId, { from: target.role ?? "user", to: role });
  });
}

/** Bans the account (optionally for N days) and revokes its sessions. */
export function banUser(db: AppDb, by: Actor, userId: string, opts: { reason?: string; expiresInDays?: number } = {}): void {
  db.transaction((tx) => {
    if (!tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).get()) throw notFound();
    assertNotLastSuperAdmin(tx, userId);
    const banExpires = opts.expiresInDays ? new Date(Date.now() + opts.expiresInDays * DAY_MS) : null;
    tx.update(user).set({ banned: true, banReason: opts.reason ?? null, banExpires }).where(eq(user.id, userId)).run();
    tx.delete(session).where(eq(session.userId, userId)).run();
    record(tx, by, "user.ban", userId, { reason: opts.reason ?? null, expiresInDays: opts.expiresInDays ?? null });
  });
}

export function unbanUser(db: AppDb, by: Actor, userId: string): void {
  db.transaction((tx) => {
    if (!tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).get()) throw notFound();
    tx.update(user).set({ banned: false, banReason: null, banExpires: null }).where(eq(user.id, userId)).run();
    record(tx, by, "user.unban", userId);
  });
}

/**
 * Approves a pending account. A rejected account (pending and banned) is re-admitted: the ban is lifted in the same transaction.
 * Idempotent: returns `changed: false` (and writes no audit row) when it was already approved.
 */
export function approveUser(db: AppDb, by: Actor, userId: string): { email: string; name: string; changed: boolean } {
  return db.transaction((tx) => {
    const target = tx.select({ email: user.email, name: user.name, approvalStatus: user.approvalStatus, banned: user.banned }).from(user).where(eq(user.id, userId)).get();
    if (!target) throw notFound();
    if (target.approvalStatus !== "pending") return { email: target.email, name: target.name, changed: false };
    const wasRejected = target.banned === true;
    const lift = wasRejected ? { banned: false, banReason: null, banExpires: null } : {};
    tx.update(user).set({ approvalStatus: "approved", approvedAt: new Date(), approvedBy: by.userId, ...lift }).where(eq(user.id, userId)).run();
    record(tx, by, "user.approve", userId, wasRejected ? { wasRejected: true } : {});
    return { email: target.email, name: target.name, changed: true };
  });
}

/** Rejects a pending account: bans it with the reason (shown to admins) and revokes its sessions; it stays `pending`. */
export function rejectUser(db: AppDb, by: Actor, userId: string, reason?: string): void {
  db.transaction((tx) => {
    const target = tx.select({ approvalStatus: user.approvalStatus, banned: user.banned }).from(user).where(eq(user.id, userId)).get();
    if (!target) throw notFound();
    if (target.approvalStatus === "pending" && target.banned === true) throw new ApiError(409, "invalid_request_error", "already_rejected", "This account was already rejected.");
    if (target.approvalStatus !== "pending") throw new ApiError(409, "invalid_request_error", "not_pending", "Only a pending account can be rejected.");
    tx.update(user).set({ banned: true, banReason: reason ?? null, banExpires: null }).where(eq(user.id, userId)).run();
    tx.delete(session).where(eq(session.userId, userId)).run();
    record(tx, by, "user.reject", userId, { reason: reason ?? null });
  });
}

/** Deletes the account with its sessions, credentials and API keys; usage rows keep their totals with a null user. */
export function deleteUser(db: AppDb, by: Actor, userId: string): void {
  db.transaction((tx) => {
    const target = tx.select({ email: user.email }).from(user).where(eq(user.id, userId)).get();
    if (!target) throw notFound();
    assertNotLastSuperAdmin(tx, userId);
    tx.delete(apikey).where(eq(apikey.referenceId, userId)).run(); // reference_id has no foreign key
    tx.delete(user).where(eq(user.id, userId)).run();
    record(tx, by, "user.delete", userId, { email: target.email });
  });
}
