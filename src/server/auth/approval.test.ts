import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { migrate, openDb, schema, type AppDb } from "../db";
import { MIGRATIONS } from "../db/migrations.gen";
import { createUser, setUserRole } from "../guards";
import { createLogger } from "../logger";
import { runHeadlessClaim } from "../setup/headless";
import { boot, BASE, cleanup, PASSWORD, signUp } from "../setup/setup.fixtures";
import { AuthHolder, type AuthHolderConfig } from "./auth.holder";
import { noClaimPort } from "./claim-port";

const CFG: AuthHolderConfig = { baseUrl: BASE, trustedOrigins: [], disableSignup: false, requireApproval: true, rateLimitEnabled: false };
const dbs: AppDb[] = [];
const logger = createLogger({ level: "error", format: "json", write: () => {} });
afterEach(() => {
  for (const db of dbs.splice(0)) db.$client.close();
  cleanup();
});

/** An already-claimed instance (noClaimPort): every sign-up is a plain user. */
function claimedHolder(cfg: Partial<AuthHolderConfig> = {}) {
  const db = openDb(":memory:");
  dbs.push(db);
  migrate(db);
  return { db, holder: new AuthHolder({ ...CFG, ...cfg }, { db, logger, secret: "x".repeat(40), claim: noClaimPort }) };
}
const statusOf = (db: AppDb, email: string) => db.select().from(schema.user).where(eq(schema.user.email, email)).get()?.approvalStatus;
const call = (holder: AuthHolder, path: string, o: { method?: string; cookie?: string; body?: unknown } = {}) =>
  holder.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: o.method ?? "GET",
      headers: { "content-type": "application/json", origin: BASE, ...(o.cookie ? { cookie: o.cookie } : {}) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    "10.0.0.1",
  );
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

describe("migration 0001_account_approval", () => {
  test("rows that existed before the upgrade are approved", () => {
    const db = openDb(":memory:");
    dbs.push(db);
    migrate(db, MIGRATIONS.slice(0, 1));
    db.$client.exec("INSERT INTO user (id, name, email) VALUES ('old', 'Old', 'old@example.test')");
    migrate(db);
    expect(db.select().from(schema.user).get()).toMatchObject({ id: "old", approvalStatus: "approved", approvedAt: null, approvedBy: null });
  });
});

describe("who starts pending", () => {
  test("a self-service sign-up is pending and the session says so", async () => {
    const { db, holder } = claimedHolder();
    const res = await signUp(holder, "b@example.com");
    expect(res.status).toBe(200);
    expect(statusOf(db, "b@example.com")).toBe("pending");
    const session = (await (await call(holder, "/get-session", { cookie: cookieOf(res) })).json()) as { user: { approvalStatus: string } };
    expect(session.user.approvalStatus).toBe("pending");
  });

  test("a client cannot choose its own status at sign-up", async () => {
    const { db, holder } = claimedHolder();
    await call(holder, "/sign-up/email", { method: "POST", body: { email: "c@example.com", password: PASSWORD, name: "C", approvalStatus: "approved" } });
    expect(statusOf(db, "c@example.com")).toBe("pending");
  });

  test("REQUIRE_APPROVAL off: new sign-ups are approved, accounts already pending stay pending", async () => {
    const { db, holder } = claimedHolder();
    await signUp(holder, "waiting@example.com");
    holder.rebuild({ ...CFG, requireApproval: false });
    await signUp(holder, "later@example.com");
    expect(statusOf(db, "later@example.com")).toBe("approved");
    expect(statusOf(db, "waiting@example.com")).toBe("pending");
  });

  test("the claiming super_admin is approved while the requirement is on", async () => {
    const t = boot({ claimMode: "first-login", nodeEnv: "development" });
    await runHeadlessClaim({
      db: t.db, holder: t.holder, claim: t.claim, logger,
      config: { setupAdminEmail: "root@example.com", setupAdminPassword: PASSWORD, setupAdminName: "Root", setupAppName: undefined },
    });
    expect(t.db.select().from(schema.user).get()).toMatchObject({ role: "super_admin", approvalStatus: "approved" });
  });

  test("admin-created accounts are approved; promoting a pending account to admin approves it", async () => {
    const { db, holder } = claimedHolder();
    const by = { userId: null, method: "cli" as const };
    await createUser(db, by, { email: "made@example.com", name: "M", password: PASSWORD, role: "user" });
    expect(statusOf(db, "made@example.com")).toBe("approved");
    await signUp(holder, "promo@example.com");
    const id = db.select().from(schema.user).where(eq(schema.user.email, "promo@example.com")).get()?.id ?? "";
    expect(statusOf(db, "promo@example.com")).toBe("pending");
    setUserRole(db, by, id, "admin");
    expect(statusOf(db, "promo@example.com")).toBe("approved");
  });
});

describe("/api/auth/* for a pending account", () => {
  async function pendingCookie() {
    const t = claimedHolder();
    const cookie = cookieOf(await signUp(t.holder, "p@example.com"));
    return { ...t, cookie };
  }
  const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;

  test("API-key create and list are refused with account_pending", async () => {
    const { holder, cookie } = await pendingCookie();
    const create = await call(holder, "/api-key/create", { method: "POST", cookie, body: { name: "k" } });
    expect(create.status).toBe(403);
    expect(await code(create)).toBe("account_pending");
    const list = await call(holder, "/api-key/list", { cookie });
    expect(list.status).toBe(403);
    expect(await code(list)).toBe("account_pending");
  });

  test("profile, sessions and sign-out stay open", async () => {
    const { holder, cookie } = await pendingCookie();
    expect((await call(holder, "/update-user", { method: "POST", cookie, body: { name: "New name" } })).status).toBe(200);
    expect((await call(holder, "/list-sessions", { cookie })).status).toBe(200);
    expect((await call(holder, "/list-accounts", { cookie })).status).toBe(200);
    expect((await call(holder, "/sign-out", { method: "POST", cookie, body: {} })).status).toBe(200);
  });

  test("once approved the same cookie can create a key", async () => {
    const { db, holder, cookie } = await pendingCookie();
    db.update(schema.user).set({ approvalStatus: "approved" }).where(eq(schema.user.email, "p@example.com")).run();
    const create = await call(holder, "/api-key/create", { method: "POST", cookie, body: { name: "k" } });
    expect(create.status).toBe(200);
  });
});
