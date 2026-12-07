import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { schema } from "../db";
import { makeApp } from "../guards/guards.fixtures";

type T = ReturnType<typeof makeApp>;
const row = (t: T, id: string) => t.db.select().from(schema.user).where(eq(schema.user.id, id)).get();
const hold = (t: T, id: string) => t.db.update(schema.user).set({ approvalStatus: "pending" }).where(eq(schema.user.id, id)).run();
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const post = (t: T, path: string, as: string, body?: unknown) => t.call(path, { method: "POST", as, body });

describe("pending accounts on session-guarded routes", () => {
  test("/api/me/usage answers 403 account_pending until approved", async () => {
    const t = makeApp();
    hold(t, "usr");
    const res = await t.call("/api/me/usage", { as: "usr" });
    expect(res.status).toBe(403);
    expect(await code(res)).toBe("account_pending");
    expect((await post(t, "/api/admin/users/usr/approve", "adm")).status).toBe(200);
    expect((await t.call("/api/me/usage", { as: "usr" })).status).toBe(200);
  });

  test("/api/session still works and exposes approvalStatus", async () => {
    const t = makeApp();
    hold(t, "usr");
    const body = (await (await t.call("/api/session", { as: "usr" })).json()) as { user: { approvalStatus: string } };
    expect(body.user.approvalStatus).toBe("pending");
  });

  test("a pending account can still leave an impersonation", async () => {
    const t = makeApp();
    hold(t, "usr");
    const res = await t.call("/api/session/stop-impersonating", { method: "POST", as: "imp:sa:usr" });
    expect(res.status).toBe(200);
  });

  test("a pending account is refused on admin routes by role first, then by approval", async () => {
    const t = makeApp();
    hold(t, "adm");
    const res = await t.call("/api/admin/stats", { as: "adm" });
    expect(res.status).toBe(403);
    expect(await code(res)).toBe("account_pending");
  });
});

describe("approve and reject", () => {
  test("admin approves a user: status, who and when are stored, one audit row", async () => {
    const t = makeApp();
    hold(t, "usr");
    expect((await post(t, "/api/admin/users/usr/approve", "adm")).status).toBe(200);
    expect(row(t, "usr")).toMatchObject({ approvalStatus: "approved", approvedBy: "adm" });
    expect(row(t, "usr")?.approvedAt).toBeInstanceOf(Date);
    expect(t.audits().map((a) => [a.action, a.actor_user_id, a.target_id])).toEqual([["user.approve", "adm", "usr"]]);
    expect((await post(t, "/api/admin/users/usr/approve", "adm")).status).toBe(200); // idempotent
    expect(t.audits()).toHaveLength(1);
  });

  test("approval emails the user once, and only on a real change", async () => {
    const t = makeApp(undefined, { notify: true });
    hold(t, "usr");
    await post(t, "/api/admin/users/usr/approve", "adm");
    await post(t, "/api/admin/users/usr/approve", "adm");
    expect(t.notified).toEqual(["usr"]);
  });

  test("the approval email never blocks the response", async () => {
    const t = makeApp(undefined, { notify: () => new Promise<void>(() => {}) });
    hold(t, "usr");
    expect((await post(t, "/api/admin/users/usr/approve", "adm")).status).toBe(200);
  });

  test("approving a rejected account re-admits it: ban lifted, audit says wasRejected", async () => {
    const t = makeApp();
    hold(t, "usr");
    await post(t, "/api/admin/users/usr/reject", "adm", { reason: "nope" });
    expect((await post(t, "/api/admin/users/usr/approve", "adm")).status).toBe(200);
    expect(row(t, "usr")).toMatchObject({ approvalStatus: "approved", banned: false, banReason: null, banExpires: null });
    expect(t.audits().map((a) => a.action)).toEqual(["user.reject", "user.approve"]);
    expect(JSON.parse(t.audits()[1]?.data_json ?? "{}")).toMatchObject({ wasRejected: true });
  });

  test("rejecting twice is 409 already_rejected with no overwrite and no extra audit row", async () => {
    const t = makeApp();
    hold(t, "usr");
    await post(t, "/api/admin/users/usr/reject", "adm", { reason: "first" });
    const again = await post(t, "/api/admin/users/usr/reject", "adm", { reason: "second" });
    expect(again.status).toBe(409);
    expect(await code(again)).toBe("already_rejected");
    expect(row(t, "usr")?.banReason).toBe("first");
    expect(t.audits()).toHaveLength(1);
  });

  test("reject bans with the reason, keeps the account pending and audits user.reject", async () => {
    const t = makeApp();
    hold(t, "usr");
    expect((await post(t, "/api/admin/users/usr/reject", "adm", { reason: "not a member" })).status).toBe(200);
    expect(row(t, "usr")).toMatchObject({ approvalStatus: "pending", banned: true, banReason: "not a member" });
    expect(t.audits().map((a) => a.action)).toEqual(["user.reject"]);
    expect(JSON.parse(t.audits()[0]?.data_json ?? "{}")).toMatchObject({ reason: "not a member" });
  });

  test("reject needs a pending target (409) and works without a body", async () => {
    const t = makeApp();
    expect((await post(t, "/api/admin/users/usr/reject", "adm")).status).toBe(409);
    hold(t, "usr");
    expect((await post(t, "/api/admin/users/usr/reject", "adm")).status).toBe(200);
  });

  test("policy: admins act on users only, super_admins on everyone but themselves, users never", async () => {
    const t = makeApp();
    for (const id of ["adm2", "sa2", "usr2"]) hold(t, id);
    expect((await post(t, "/api/admin/users/adm2/approve", "adm")).status).toBe(403);
    expect((await post(t, "/api/admin/users/sa2/reject", "adm")).status).toBe(403);
    expect((await post(t, "/api/admin/users/usr2/approve", "usr")).status).toBe(403);
    expect((await post(t, "/api/admin/users/adm2/approve", "sa")).status).toBe(200);
    expect((await post(t, "/api/admin/users/sa2/approve", "sa")).status).toBe(200);
    expect((await post(t, "/api/admin/users/sa/approve", "sa")).status).toBe(403); // never yourself
    expect((await post(t, "/api/admin/users/ghost/approve", "adm")).status).toBe(404);
  });
});

describe("admin listing", () => {
  test("?approval=pending lists waiting accounts only (not rejected ones); stats.pendingCount agrees", async () => {
    const t = makeApp();
    for (const id of ["usr", "usr2"]) hold(t, id);
    await post(t, "/api/admin/users/usr2/reject", "adm");
    const list = (await (await t.call("/api/admin/users?approval=pending", { as: "adm" })).json()) as { items: { id: string; approvalStatus: string }[]; total: number };
    expect(list.items.map((u) => [u.id, u.approvalStatus])).toEqual([["usr", "pending"]]);
    expect(list.total).toBe(1);
    const stats = (await (await t.call("/api/admin/stats", { as: "adm" })).json()) as { pendingCount: number };
    expect(stats.pendingCount).toBe(1);
    const approved = (await (await t.call("/api/admin/users?approval=approved&limit=100", { as: "adm" })).json()) as { items: { id: string }[] };
    expect(approved.items.map((u) => u.id)).not.toContain("usr");
  });
});
