import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { ensureInstanceRow, schema } from "../db";
import { makeApp } from "../guards/guards.fixtures";

describe("GET /api/session", () => {
  test("signed out: user null, instance state from the DB", async () => {
    const t = makeApp();
    expect(await (await t.call("/api/session")).json()).toEqual({ instance: "unclaimed", user: null, impersonatedBy: null });
    ensureInstanceRow(t.db);
    t.db.update(schema.instanceState).set({ state: "claimed" }).where(eq(schema.instanceState.id, 1)).run();
    expect(((await (await t.call("/api/session")).json()) as { instance: string }).instance).toBe("claimed");
  });

  test("signed in: user fields without secrets; banned counts as signed out", async () => {
    const t = makeApp();
    const res = await t.call("/api/session", { as: "adm" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      instance: "unclaimed", impersonatedBy: null,
      user: { id: "adm", name: "Name adm", email: "adm@example.test", image: null, role: "admin", approvalStatus: "approved", locale: null, theme: null },
    });
    t.db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "adm")).run();
    expect(((await (await t.call("/api/session", { as: "adm" })).json()) as { user: unknown }).user).toBeNull();
  });
});

describe("POST /api/session/stop-impersonating", () => {
  test("anonymous 401; a normal session 400", async () => {
    const t = makeApp();
    expect((await t.call("/api/session/stop-impersonating", { method: "POST" })).status).toBe(401);
    expect((await t.call("/api/session/stop-impersonating", { method: "POST", as: "sa" })).status).toBe(400);
    expect(t.audits()).toEqual([]);
  });

  test("impersonated session: reports the admin, forwards the restored cookie and audits stop", async () => {
    const t = makeApp();
    const cookie = "imp:sa:usr";
    expect(((await (await t.call("/api/session", { as: cookie })).json()) as { impersonatedBy: string }).impersonatedBy).toBe("sa");
    const res = await t.call("/api/session/stop-impersonating", { method: "POST", as: cookie });
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toEqual(["better-auth.session_token=restored; Path=/"]);
    expect(t.sessions.stopped).toBe(1);
    expect(t.audits().map((a) => [a.action, a.actor_user_id, a.target_id])).toEqual([["user.impersonate_stop", "sa", "usr"]]);
  });
});
