import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { schema } from "../db";
import { makeApp } from "../guards/guards.fixtures";

const roleOf = (t: ReturnType<typeof makeApp>, id: string) => t.db.select().from(schema.user).where(eq(schema.user.id, id)).get()?.role;
const userExists = (t: ReturnType<typeof makeApp>, id: string) => !!t.db.select().from(schema.user).where(eq(schema.user.id, id)).get();

const ADMIN_ROUTES: { method: string; path: string; body?: unknown }[] = [
  { method: "GET", path: "/api/admin/stats" },
  { method: "GET", path: "/api/admin/users" },
  { method: "GET", path: "/api/admin/usage" },
  { method: "POST", path: "/api/admin/users", body: { email: "n@example.test", name: "N", password: "longenough1" } },
  { method: "POST", path: "/api/admin/users/usr2/ban" },
  { method: "POST", path: "/api/admin/users/usr2/unban" },
  { method: "POST", path: "/api/admin/users/usr2/approve" },
  { method: "DELETE", path: "/api/admin/users/usr2" },
];

describe("401/403 matrix", () => {
  test.each(ADMIN_ROUTES)("$method $path: anonymous 401, user 403, admin and super_admin pass the guard", async (r) => {
    const t = makeApp();
    expect((await t.call(r.path, { method: r.method, body: r.body })).status).toBe(401);
    const asUser = await t.call(r.path, { method: r.method, body: r.body, as: "usr" });
    expect(asUser.status).toBe(403);
    expect(((await asUser.json()) as { error: { code: string } }).error.code).toBe("forbidden");
    for (const as of ["adm", "sa"]) {
      const ok = await makeApp().call(r.path, { method: r.method, body: r.body, as });
      expect([200, 201]).toContain(ok.status);
    }
  });

  test("/api/me/usage needs a session, any role; a banned session gets 403", async () => {
    const t = makeApp();
    expect((await t.call("/api/me/usage")).status).toBe(401);
    for (const as of ["usr", "adm", "sa"]) expect((await t.call("/api/me/usage", { as })).status).toBe(200);
    t.db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "usr")).run();
    const banned = await t.call("/api/me/usage", { as: "usr" });
    expect(banned.status).toBe(403);
    expect(((await banned.json()) as { error: { code: string } }).error.code).toBe("account_banned");
  });
});

describe("who may be targeted", () => {
  test("admin bans/unbans/deletes a user; each action is audited with the actor", async () => {
    const t = makeApp();
    expect((await t.call("/api/admin/users/usr/ban", { method: "POST", as: "adm", body: { reason: "spam", expiresInDays: 3 } })).status).toBe(200);
    const row = t.db.select().from(schema.user).where(eq(schema.user.id, "usr")).get();
    expect(row?.banned).toBe(true);
    expect(row?.banReason).toBe("spam");
    expect(row?.banExpires && row.banExpires.getTime() > Date.now()).toBe(true);
    expect((await t.call("/api/admin/users/usr/unban", { method: "POST", as: "adm" })).status).toBe(200);
    expect(roleOf(t, "usr")).toBe("user");
    expect((await t.call("/api/admin/users/usr2", { method: "DELETE", as: "adm" })).status).toBe(200);
    expect(userExists(t, "usr2")).toBe(false);
    expect(t.audits().map((a) => [a.action, a.actor_user_id, a.target_id])).toEqual([
      ["user.ban", "adm", "usr"], ["user.unban", "adm", "usr"], ["user.delete", "adm", "usr2"],
    ]);
    expect(JSON.parse(t.audits()[0]?.data_json ?? "{}")).toMatchObject({ method: "api", reason: "spam", expiresInDays: 3 });
  });

  test("admin cannot touch admins or super_admins, nor themselves", async () => {
    const t = makeApp();
    for (const id of ["adm2", "sa", "adm"]) {
      expect((await t.call(`/api/admin/users/${id}/ban`, { method: "POST", as: "adm" })).status).toBe(403);
      expect((await t.call(`/api/admin/users/${id}`, { method: "DELETE", as: "adm" })).status).toBe(403);
    }
    expect(userExists(t, "sa") && userExists(t, "adm2")).toBe(true);
    expect(t.audits()).toEqual([]);
  });

  test("super_admin may ban/delete admins and other super_admins but not themselves", async () => {
    const t = makeApp();
    expect((await t.call("/api/admin/users/adm/ban", { method: "POST", as: "sa" })).status).toBe(200);
    expect((await t.call("/api/admin/users/adm2", { method: "DELETE", as: "sa" })).status).toBe(200);
    expect((await t.call("/api/admin/users/sa2", { method: "DELETE", as: "sa" })).status).toBe(200);
    expect((await t.call("/api/admin/users/sa", { method: "DELETE", as: "sa" })).status).toBe(403);
    expect((await t.call("/api/admin/users/sa/ban", { method: "POST", as: "sa" })).status).toBe(403);
  });

  test("unknown target 404; bad ban body 400", async () => {
    const t = makeApp();
    expect((await t.call("/api/admin/users/nope/ban", { method: "POST", as: "adm" })).status).toBe(404);
    expect((await t.call("/api/admin/users/usr/ban", { method: "POST", as: "adm", body: { expiresInDays: 0 } })).status).toBe(400);
  });
});

describe("create user", () => {
  const body = (extra = {}) => ({ email: "New@Example.test", name: "New", password: "longenough1", ...extra });

  test("admin creates a plain user (email lowercased, credential stored hashed) and cannot pick a role", async () => {
    const t = makeApp();
    const ok = await t.call("/api/admin/users", { method: "POST", as: "adm", body: body() });
    expect(ok.status).toBe(201);
    const created = (await ok.json()) as { id: string; email: string; role: string };
    expect(created).toMatchObject({ email: "new@example.test", role: "user" });
    const acct = t.db.select().from(schema.account).where(eq(schema.account.userId, created.id)).get();
    expect(acct?.providerId).toBe("credential");
    expect(acct?.password).not.toContain("longenough1");
    for (const role of ["admin", "super_admin"]) {
      expect((await t.call("/api/admin/users", { method: "POST", as: "adm", body: body({ email: `${role}@example.test`, role }) })).status).toBe(403);
    }
    expect(t.audits().map((a) => a.action)).toEqual(["user.create"]);
  });

  test("super_admin may choose the role; duplicate email 409; weak password 400", async () => {
    const t = makeApp();
    expect((await t.call("/api/admin/users", { method: "POST", as: "sa", body: body({ role: "admin" }) })).status).toBe(201);
    expect((await t.call("/api/admin/users", { method: "POST", as: "sa", body: body() })).status).toBe(409);
    expect((await t.call("/api/admin/users", { method: "POST", as: "sa", body: body({ email: "x@example.test", password: "short" }) })).status).toBe(400);
  });
});

describe("users list", () => {
  function seeded() {
    const t = makeApp();
    for (let i = 0; i < 25; i++) {
      t.db.insert(schema.user).values({ id: `p${i}`, name: `Person ${i}`, email: `p${i}@list.test`, role: "user", createdAt: new Date(1_000 + i) }).run();
    }
    return t;
  }
  const list = async (t: ReturnType<typeof makeApp>, qs: string) =>
    (await (await t.call(`/api/admin/users?${qs}`, { as: "adm" })).json()) as { items: { id: string; email: string }[]; total: number; limit: number; offset: number };

  test("pagination bounds: default 20, max 100, bad values 400, offset past the end is empty", async () => {
    const t = seeded();
    const first = await list(t, "");
    expect([first.items.length, first.total, first.limit, first.offset]).toEqual([20, 31, 20, 0]);
    expect((await list(t, "limit=100")).items.length).toBe(31);
    for (const qs of ["limit=101", "limit=0", "offset=-1", "limit=abc", "sort=password", "role=root", "banned=maybe"]) {
      expect((await t.call(`/api/admin/users?${qs}`, { as: "adm" })).status).toBe(400);
    }
    expect((await list(t, "offset=1000")).items).toEqual([]);
  });

  test("stable paging: pages of 10 sorted by name concatenate without gaps or repeats", async () => {
    const t = seeded();
    const ids: string[] = [];
    for (const offset of [0, 10, 20, 30]) ids.push(...(await list(t, `sort=role&order=asc&limit=10&offset=${offset}`)).items.map((i) => i.id));
    expect(new Set(ids).size).toBe(31);
  });

  test("search matches name or email case-insensitively and treats % and _ literally", async () => {
    const t = seeded();
    t.db.insert(schema.user).values({ id: "pct", name: "100% real", email: "pct@list.test" }).run();
    t.db.insert(schema.user).values({ id: "und", name: "a_b", email: "und@list.test" }).run();
    expect((await list(t, "search=PERSON 1")).total).toBe(11);
    expect((await list(t, "search=p7%40list")).items.map((i) => i.id)).toEqual(["p7"]);
    expect((await list(t, "search=%25")).items.map((i) => i.id)).toEqual(["pct"]);
    expect((await list(t, "search=_")).items.map((i) => i.id).sort()).toEqual(["und"]);
    expect((await list(t, "search=a_b")).items.map((i) => i.id)).toEqual(["und"]);
    expect((await list(t, "search=%27%3B%20drop%20table%20user%3B--")).total).toBe(0);
  });

  test("filters by role and banned; sorts by email both ways", async () => {
    const t = seeded();
    t.db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "p3")).run();
    expect((await list(t, "banned=true")).items.map((i) => i.id)).toEqual(["p3"]);
    expect((await list(t, "banned=false&limit=100")).total).toBe(30);
    expect((await list(t, "role=admin")).total).toBe(2);
    expect((await list(t, "role=user&limit=100")).total).toBe(27);
    const asc = (await list(t, "sort=email&order=asc&limit=3")).items.map((i) => i.email);
    const desc = (await list(t, "sort=email&order=desc&limit=3")).items.map((i) => i.email);
    expect(asc).toEqual([...asc].sort());
    expect(desc).toEqual([...desc].sort().reverse());
    expect(asc[0]).not.toBe(desc[0]);
  });
});

describe("stats and usage", () => {
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  function withUsage() {
    const t = makeApp();
    t.db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "usr2")).run();
    const put = (d: string, subject: string, userId: string | null, requests: number, chars: number, audioMs: number) =>
      t.db.insert(schema.apiUsageDaily).values({ day: d, subject, userId, requests, chars, audioMs, errors: 1 }).run();
    put(day(0), "session:usr", "usr", 3, 300, 3000);
    put(day(0), "config:0", null, 1, 100, 1000);
    put(day(3), "session:usr", "usr", 2, 200, 2000);
    put(day(6), "session:adm", "adm", 4, 400, 4000);
    put(day(7), "session:adm", "adm", 100, 10_000, 100_000); // outside 7d
    return t;
  }

  test("stats aggregate users by role/banned and usage for today and the last 7 days", async () => {
    const t = withUsage();
    const s = (await (await t.call("/api/admin/stats", { as: "adm" })).json()) as {
      users: { total: number; byRole: Record<string, number>; banned: number };
      usage: { today: Record<string, number>; last7d: Record<string, number> };
    };
    expect(s.users).toEqual({ total: 6, byRole: { user: 2, admin: 2, super_admin: 2 }, banned: 1 });
    expect(s.usage.today).toEqual({ requests: 4, chars: 400, audioMs: 4000 });
    expect(s.usage.last7d).toEqual({ requests: 10, chars: 1000, audioMs: 10_000 });
  });

  test("admin usage joins names, orders by chars and pages; me/usage shows only the caller's rows", async () => {
    const t = withUsage();
    const all = (await (await t.call("/api/admin/usage?range=7d", { as: "adm" })).json()) as { items: { userId: string | null; name: string | null; email: string | null; chars: number }[]; total: number };
    expect(all.total).toBe(3);
    expect(all.items.map((i) => [i.userId, i.name, i.chars])).toEqual([["adm", "Name adm", 400], ["usr", "Name usr", 500], [null, null, 100]].sort((a, b) => (b[2] as number) - (a[2] as number)));
    expect(all.items[1]?.email).toBe("adm@example.test");
    const page = (await (await t.call("/api/admin/usage?limit=1&offset=1", { as: "adm" })).json()) as { items: unknown[]; total: number };
    expect([page.items.length, page.total]).toEqual([1, 3]);
    expect((await t.call("/api/admin/usage?range=1y", { as: "adm" })).status).toBe(400);

    const mine = (await (await t.call("/api/me/usage?range=7d", { as: "usr" })).json()) as { items: { subject: string; chars: number }[]; total: number };
    expect(mine.items.map((i) => [i.subject, i.chars])).toEqual([["session:usr", 300], ["session:usr", 200]]);
    expect(mine.total).toBe(2);
    const today = (await (await t.call("/api/me/usage?range=today", { as: "usr" })).json()) as { total: number };
    expect(today.total).toBe(1);
  });
});
