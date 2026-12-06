import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { ROLES, type Role } from "../../shared/roles";
import { schema } from "../db";
import { ApiError } from "../http/errors";
import { makeApp } from "./guards.fixtures";
import { assertNotLastSuperAdmin, canManage, type ManageAction } from "./policy";
import { banUser, deleteUser, setUserRole, unbanUser } from "./user.ops";

const who = (id: string, role: Role) => ({ id, role });

describe("canManage", () => {
  const actions: ManageAction[] = ["ban", "unban", "delete"];
  test("user never manages anyone", () => {
    for (const target of ROLES) for (const a of [...actions, "set_role" as const]) expect(canManage(who("a", "user"), who("t", target), a)).toBe(false);
  });
  test("admin manages `user` accounts only, never roles, never self", () => {
    for (const a of actions) {
      expect(canManage(who("a", "admin"), who("t", "user"), a)).toBe(true);
      expect(canManage(who("a", "admin"), who("t", "admin"), a)).toBe(false);
      expect(canManage(who("a", "admin"), who("t", "super_admin"), a)).toBe(false);
      expect(canManage(who("a", "admin"), who("a", "admin"), a)).toBe(false);
    }
    for (const target of ROLES) expect(canManage(who("a", "admin"), who("t", target), "set_role")).toBe(false);
  });
  test("super_admin manages everyone but themselves; only they change roles", () => {
    for (const target of ROLES) for (const a of actions) expect(canManage(who("a", "super_admin"), who("t", target), a)).toBe(true);
    for (const a of actions) expect(canManage(who("a", "super_admin"), who("a", "super_admin"), a)).toBe(false);
    expect(canManage(who("a", "super_admin"), who("t", "user"), "set_role")).toBe(true);
  });
});

describe("last super_admin", () => {
  const cli = { userId: null, method: "cli" as const };
  const lastError = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      return e instanceof ApiError ? [e.status, e.code] : e;
    }
    return "no error";
  };

  test("assertNotLastSuperAdmin throws 409 only for the sole super_admin", () => {
    const t = makeApp();
    expect(lastError(() => assertNotLastSuperAdmin(t.db, "adm"))).toBe("no error");
    expect(lastError(() => assertNotLastSuperAdmin(t.db, "sa"))).toBe("no error"); // two exist
    t.db.update(schema.user).set({ role: "user" }).where(eq(schema.user.id, "sa2")).run();
    expect(lastError(() => assertNotLastSuperAdmin(t.db, "sa"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => assertNotLastSuperAdmin(t.db, "missing"))).toBe("no error");
  });

  test("demote, ban and delete of the sole super_admin are refused and leave no audit row", () => {
    const t = makeApp([{ id: "sa", role: "super_admin" }, { id: "usr", role: "user" }]);
    expect(lastError(() => setUserRole(t.db, cli, "sa", "admin"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => banUser(t.db, cli, "sa"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => deleteUser(t.db, cli, "sa"))).toEqual([409, "last_super_admin"]);
    expect(t.db.select().from(schema.user).where(eq(schema.user.id, "sa")).get()?.role).toBe("super_admin");
    expect(t.audits()).toEqual([]);
  });

  test("a banned super_admin does not count: the only active one cannot be banned, demoted or deleted", () => {
    const t = makeApp([{ id: "sa", role: "super_admin" }, { id: "sa2", role: "super_admin" }]);
    t.db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "sa2")).run();
    expect(lastError(() => banUser(t.db, cli, "sa"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => setUserRole(t.db, cli, "sa", "admin"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => deleteUser(t.db, cli, "sa"))).toEqual([409, "last_super_admin"]);
    expect(lastError(() => deleteUser(t.db, cli, "sa2"))).toBe("no error"); // removing the already-banned one locks nobody out
    // an expired temporary ban counts as active again
    const t2 = makeApp([{ id: "sa", role: "super_admin" }, { id: "sa2", role: "super_admin" }]);
    t2.db.update(schema.user).set({ banned: true, banExpires: new Date(Date.now() - 1000) }).where(eq(schema.user.id, "sa2")).run();
    expect(lastError(() => banUser(t2.db, cli, "sa"))).toBe("no error");
  });

  test("once a second super_admin exists the first can be demoted; role change is audited with from/to", () => {
    const t = makeApp([{ id: "sa", role: "super_admin" }, { id: "usr", role: "user" }]);
    setUserRole(t.db, cli, "usr", "super_admin");
    setUserRole(t.db, cli, "sa", "admin");
    expect(t.audits().map((a) => [a.action, a.actor_user_id, a.target_id, JSON.parse(a.data_json ?? "{}")])).toEqual([
      ["user.role_change", null, "usr", { method: "cli", from: "user", to: "super_admin" }],
      ["user.role_change", null, "sa", { method: "cli", from: "super_admin", to: "admin" }],
    ]);
  });

  test("ban revokes sessions, unban clears the ban fields, delete removes API keys", () => {
    const t = makeApp([{ id: "sa", role: "super_admin" }, { id: "usr", role: "user" }]);
    t.db.insert(schema.session).values({ id: "s1", userId: "usr", token: "tok", expiresAt: new Date(Date.now() + 1e6), updatedAt: new Date() }).run();
    t.db.insert(schema.apikey).values({ id: "k1", referenceId: "usr", key: "hash", createdAt: new Date(), updatedAt: new Date() }).run();
    banUser(t.db, cli, "usr", { reason: "x", expiresInDays: 1 });
    expect(t.db.select().from(schema.session).all()).toEqual([]);
    unbanUser(t.db, cli, "usr");
    expect(t.db.select().from(schema.user).where(eq(schema.user.id, "usr")).get()).toMatchObject({ banned: false, banReason: null, banExpires: null });
    deleteUser(t.db, cli, "usr");
    expect(t.db.select().from(schema.apikey).all()).toEqual([]);
  });
});
