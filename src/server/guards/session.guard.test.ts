import { afterEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { AuthHolder } from "../auth/auth.holder";
import { migrate, openDb, schema, type AppDb } from "../db";
import { createLogger } from "../logger";
import { betterAuthSessions } from "./session.guard";

const BASE = "http://localhost:3000";
const PASSWORD = "correct horse battery"; // test-only
const dbs: AppDb[] = [];
afterEach(() => void dbs.splice(0).forEach((d) => d.$client.close()));

/** Cookie header from Set-Cookie headers: later values win, expired (empty) ones drop out. */
function cookieOf(res: Response, prev = ""): string {
  const jar = new Map(prev.split("; ").filter(Boolean).map((c) => [c.split("=")[0] ?? "", c] as const));
  for (const c of res.headers.getSetCookie()) {
    const pair = c.split(";")[0] ?? "";
    const name = pair.split("=")[0] ?? "";
    if (pair.endsWith("=")) jar.delete(name);
    else jar.set(name, pair);
  }
  return [...jar.values()].join("; ");
}

async function setup() {
  const db = openDb(":memory:");
  dbs.push(db);
  migrate(db);
  const logger = createLogger({ level: "error", format: "json", write: () => {} });
  const holder = new AuthHolder({ baseUrl: BASE, trustedOrigins: [], disableSignup: false, rateLimitEnabled: false }, { db, logger, secret: "x".repeat(40) });
  const signUp = async (email: string) => {
    const res = await holder.handler(new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email, password: PASSWORD, name: email.split("@")[0] }),
    }), "10.0.0.1");
    return { cookie: cookieOf(res), id: ((await res.json()) as { user: { id: string } }).user.id };
  };
  return { db, holder, sessions: betterAuthSessions(holder), signUp };
}

test("adapter reads the better-auth session: role, profile fields, banned", async () => {
  const t = await setup();
  const u = await t.signUp("a@example.com");
  const req = new Request(`${BASE}/api/session`, { headers: { cookie: u.cookie } });
  expect(await t.sessions.current(req)).toMatchObject({ userId: u.id, email: "a@example.com", name: "a", role: "user", banned: false, impersonatedBy: null });
  t.db.update(schema.user).set({ role: "admin", banned: true }).where(eq(schema.user.id, u.id)).run();
  expect(await t.sessions.current(req)).toMatchObject({ role: "admin", banned: true });
  expect(await t.sessions.current(new Request(`${BASE}/api/session`))).toBeNull();
});

test("impersonation: session shows impersonatedBy; stopImpersonating restores the admin session cookie", async () => {
  const t = await setup();
  const admin = await t.signUp("root@example.com");
  const victim = await t.signUp("v@example.com");
  t.db.update(schema.user).set({ role: "super_admin" }).where(eq(schema.user.id, admin.id)).run();

  const imp = await t.holder.current.api.impersonateUser({ headers: new Headers({ cookie: admin.cookie }), body: { userId: victim.id }, asResponse: true });
  const impCookie = cookieOf(imp, admin.cookie);
  const asVictim = new Request(`${BASE}/x`, { headers: { cookie: impCookie, origin: BASE } });
  expect(await t.sessions.current(asVictim)).toMatchObject({ userId: victim.id, impersonatedBy: admin.id });

  const stop = await t.sessions.stopImpersonating(asVictim);
  expect(stop.ok).toBe(true);
  const restored = await t.sessions.current(new Request(`${BASE}/x`, { headers: { cookie: cookieOf(stop, impCookie) } }));
  expect(restored).toMatchObject({ userId: admin.id, impersonatedBy: null });
});
