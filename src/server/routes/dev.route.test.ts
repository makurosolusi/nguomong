import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { audit } from "../audit";
import { FakeAuth } from "../app.fixtures";
import { ConfigRuntime } from "../config";
import { ensureInstanceRow, migrate, openDb, schema, type AppDb } from "../db";
import { ApiError } from "../http/errors";
import { createLogger } from "../logger";
import { LogRing } from "../logger/ring";
import { DbSettingsStore } from "../settings";
import { ServiceState } from "../tts/service/state";
import { docsRoute } from "./docs.route";
import { devRoutes, type DevAuth } from "./dev.route";

let dir: string;
let db: AppDb;
let ring: LogRing;
let impersonateError: Error | null;
const sessions = new FakeAuth();

const fakeAuth: DevAuth = {
  smtpConfigured: false,
  impersonate: async () => {
    if (impersonateError) throw impersonateError;
    return new Response("{}", { headers: { "set-cookie": "session=imp; Path=/" } });
  },
};

async function boot(env: Record<string, string> = {}) {
  const runtime = new ConfigRuntime({ flags: {}, env: { DATA_DIR: dir, DB_PATH: join(dir, "t.db"), ...env }, ctx: { compiled: false, cwd: dir, execDir: dir, isTTY: false } });
  const store = new DbSettingsStore(db);
  await runtime.withSettings(store);
  const state = new ServiceState();
  const logger = createLogger({ level: "debug", format: "json", write: () => {}, ring });
  const attach = (_a: unknown, ctx: { auth?: unknown }) => void Object.assign(ctx, { auth: sessions });
  const guard = async (req: Request) => {
    if (req.headers.get("x-role") !== "super_admin") throw new ApiError(403, "invalid_request_error", "forbidden", "Developer access required.");
    return { userId: "dev1" };
  };
  const app = createApp({
    config: { ttsApiKeys: [], nodeEnv: "production", trustProxy: false, defaultTtsLang: "id", ttsDefaultSteps: 8, ttsVoiceAliases: {} },
    state, logger, socketIp: () => "127.0.0.1",
    // Same derivation as startServer in main.ts: read the live runtime config on every request.
    authFlags: () => ({ google: !!(runtime.config.googleClientId && runtime.config.googleClientSecret), signupDisabled: runtime.config.disableSignup }),
    plugins: [attach, devRoutes({ db, runtime, store, auth: fakeAuth, logs: ring, requireSuperAdmin: guard }), docsRoute],
  });
  const call = (path: string, init: RequestInit = {}) => app.handle(new Request(`http://localhost${path}`, { ...init, headers: { "x-role": "super_admin", "content-type": "application/json", ...init.headers as Record<string, string> } }));
  return { call, runtime };
}
const send = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ngm-dev-"));
  db = openDb(join(dir, "t.db"));
  migrate(db);
  ensureInstanceRow(db);
  ring = new LogRing();
  impersonateError = null;
  for (const [id, role] of [["dev1", "super_admin"], ["dev2", "super_admin"], ["u1", "user"]] as const) {
    db.insert(schema.user).values({ id, name: id, email: `${id}@x.test`, role }).run();
  }
});
afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("role gate", () => {
  test("every /api/dev route refuses a caller the guard rejects", async () => {
    const { call } = await boot();
    const h = { "x-role": "admin" };
    const routes: [string, string][] = [
      ["GET", "/api/dev/info"], ["GET", "/api/dev/users"], ["POST", "/api/dev/users/u1/role"], ["POST", "/api/dev/users/u1/impersonate"],
      ["GET", "/api/dev/settings"], ["PUT", "/api/dev/settings/LOG_LEVEL"], ["DELETE", "/api/dev/settings/LOG_LEVEL"],
      ["GET", "/api/dev/audit-log"], ["GET", "/api/dev/logs"],
    ];
    for (const [method, path] of routes) expect((await call(path, { method, headers: h })).status).toBe(403);
  });
});

describe("info", () => {
  test("reports the system and the SMTP notice", async () => {
    const { call } = await boot();
    const body = await (await call("/api/dev/info")).json();
    expect(body).toMatchObject({ mode: "development", smtp: { configured: false, noticeKey: "dev.smtpNotConfigured" }, instance: { state: "unclaimed" } });
    expect(body.db.sizeBytes).toBeGreaterThan(0);
    expect(body.configSources.default).toBeGreaterThan(0);
  });
});

describe("settings", () => {
  test("maps SettingsError codes to statuses and returns restartRequired", async () => {
    const { call } = await boot({ LOG_FORMAT: "json" });
    const put = (key: string, value: string) => call(`/api/dev/settings/${key}`, send("PUT", { value }));
    expect((await put("NOPE", "x")).status).toBe(404);
    expect((await put("LOG_FORMAT", "pretty")).status).toBe(409); // env-locked
    expect((await put("NODE_ENV", "production")).status).toBe(409); // boot scope
    expect((await put("LOG_LEVEL", "loud")).status).toBe(400);
    expect(await (await put("LOG_LEVEL", "debug")).json()).toEqual({ restartRequired: false });
    expect(await (await put("TTS_WORKERS", "3")).json()).toEqual({ restartRequired: true });
    expect((await call("/api/dev/settings/LOG_LEVEL", send("DELETE"))).status).toBe(200);
    expect((await call("/api/dev/settings/LOG_FORMAT", send("DELETE"))).status).toBe(409);
    expect((await call("/api/dev/settings/LOG_LEVEL", send("PUT", { nope: 1 }))).status).toBe(400);
  });

  test("lists settings with lockedBy and masked secrets", async () => {
    const { call } = await boot({ LOG_FORMAT: "json", BETTER_AUTH_SECRET: "s3cret-value-that-is-long-enough-0123456789" });
    const { items } = await (await call("/api/dev/settings")).json();
    const by = (k: string) => items.find((i: { key: string }) => i.key === k);
    expect(by("logFormat")).toMatchObject({ editable: false, lockedBy: { kind: "env" } });
    expect(by("betterAuthSecret").value).not.toContain("s3cret");
  });
});

describe("users", () => {
  test("lists with keyset paging", async () => {
    const { call } = await boot();
    const p1 = await (await call("/api/dev/users?limit=2")).json();
    expect(p1.items.map((u: { id: string }) => u.id)).toEqual(["dev1", "dev2"]);
    const p2 = await (await call(`/api/dev/users?limit=2&cursor=${p1.nextCursor}`)).json();
    expect(p2).toMatchObject({ items: [{ id: "u1", role: "user" }], nextCursor: null });
  });

  test("role change is atomic: the last active super_admin is refused with nothing written, otherwise applied and audited", async () => {
    const { call } = await boot();
    db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, "dev2")).run(); // a banned super_admin does not count
    const refused = await call("/api/dev/users/dev1/role", send("POST", { role: "user" }));
    expect(refused.status).toBe(409);
    expect(db.select({ role: schema.user.role }).from(schema.user).where(eq(schema.user.id, "dev1")).get()?.role).toBe("super_admin");
    expect(db.select().from(schema.auditLog).all()).toHaveLength(0);

    expect((await call("/api/dev/users/u1/role", send("POST", { role: "admin" }))).status).toBe(200);
    expect(db.select({ role: schema.user.role }).from(schema.user).where(eq(schema.user.id, "u1")).get()?.role).toBe("admin");
    expect(db.select().from(schema.auditLog).get()).toMatchObject({ action: "user.role_change", actorUserId: "dev1", targetId: "u1" });
    expect((await call("/api/dev/users/u1/role", send("POST", { role: "root" }))).status).toBe(400);
    expect((await call("/api/dev/users/ghost/role", send("POST", { role: "user" }))).status).toBe(404);
  });

  test("a better-auth refusal while impersonating is a 4xx, not a 500", async () => {
    const { call } = await boot();
    impersonateError = new APIError("FORBIDDEN", { message: "You cannot impersonate admins" });
    const res = await call("/api/dev/users/u1/impersonate", send("POST"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "impersonation_failed" } });
  });

  test("impersonation: refused for a super_admin, cookie forwarded and audited otherwise", async () => {
    const { call } = await boot();
    expect((await call("/api/dev/users/dev2/impersonate", send("POST"))).status).toBe(403);
    expect(db.select().from(schema.auditLog).all()).toHaveLength(0);
    const ok = await call("/api/dev/users/u1/impersonate", send("POST"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("session=imp");
    expect(db.select().from(schema.auditLog).get()).toMatchObject({ action: "user.impersonate_start", targetId: "u1" });
  });
});

describe("/api/meta auth flags", () => {
  test("follow settings changes without a restart", async () => {
    const { call } = await boot();
    const flags = async () => ((await (await call("/api/meta")).json()) as { auth: { google: boolean; signupDisabled: boolean } }).auth;
    expect(await flags()).toMatchObject({ google: false, signupDisabled: false });
    const put = (key: string, value: string) => call(`/api/dev/settings/${key}`, send("PUT", { value }));
    expect((await put("DISABLE_SIGNUP", "true")).status).toBe(200);
    expect(await flags()).toMatchObject({ google: false, signupDisabled: true });
    // Google needs both halves of the credential pair.
    expect((await put("GOOGLE_CLIENT_ID", "id.apps.example")).status).toBe(200);
    expect((await flags()).google).toBe(false);
    expect((await put("GOOGLE_CLIENT_SECRET", "shh-secret-value")).status).toBe(200);
    expect(await flags()).toMatchObject({ google: true, signupDisabled: true });
    expect((await call("/api/dev/settings/DISABLE_SIGNUP", send("DELETE"))).status).toBe(200);
    expect(await flags()).toMatchObject({ google: true, signupDisabled: false });
  });
});

describe("audit-log and logs", () => {
  test("joins actor and target user names; a deleted user comes back null", async () => {
    const { call } = await boot();
    db.insert(schema.user).values({ id: "gone", name: "Gone", email: "gone@x.test", role: "user" }).run();
    audit(db, { action: "user.ban", actorUserId: "dev1", targetType: "user", targetId: "u1" });
    audit(db, { action: "user.role_change", actorUserId: "gone", targetType: "user", targetId: "gone" });
    audit(db, { action: "settings.update", actorUserId: "dev1", targetType: "setting", targetId: "u1" });
    db.delete(schema.user).where(eq(schema.user.id, "gone")).run();
    const { items } = await (await call("/api/dev/audit-log")).json();
    expect(items[2]).toMatchObject({ actorName: "dev1", actorEmail: "dev1@x.test", targetName: "u1", targetEmail: "u1@x.test" });
    // actor_user_id is ON DELETE SET NULL (reads as "System"); a deleted *target* keeps its id with no name.
    expect(items[1]).toMatchObject({ actorUserId: null, actorName: null, targetId: "gone", targetName: null, targetEmail: null });
    expect(items[0]).toMatchObject({ targetType: "setting", targetName: null }); // only user targets are joined
  });

  test("info resolves the instance owner", async () => {
    const { call } = await boot();
    db.update(schema.instanceState).set({ ownerUserId: "u1" }).run();
    expect((await (await call("/api/dev/info")).json()).instance).toMatchObject({ ownerUserId: "u1", ownerName: "u1", ownerEmail: "u1@x.test" });
  });

  test("audit log pages newest first and filters by action", async () => {
    const { call } = await boot();
    audit(db, { action: "secret.rotate" });
    audit(db, { action: "user.ban", actorUserId: "dev1" });
    audit(db, { action: "secret.rotate" });
    const p1 = await (await call("/api/dev/audit-log?limit=2")).json();
    expect(p1.items).toHaveLength(2);
    const p2 = await (await call(`/api/dev/audit-log?limit=2&cursor=${p1.nextCursor}`)).json();
    expect(p2.items).toHaveLength(1);
    expect(p2.nextCursor).toBeNull();
    const rot = await (await call("/api/dev/audit-log?action=secret.rotate")).json();
    expect(rot.items).toHaveLength(2);
    expect((await (await call("/api/dev/audit-log?actor=dev1")).json()).items).toHaveLength(1);
    expect((await call("/api/dev/audit-log?limit=1000")).status).toBe(400);
  });

  test("logs page by cursor and filter by level and text", async () => {
    const { call } = await boot();
    const log = createLogger({ level: "debug", format: "json", write: () => {}, ring });
    for (let i = 0; i < 5; i++) log.info(`line ${i}`);
    log.error("boom", { code: 7 });
    const p1 = await (await call("/api/dev/logs?limit=3&level=info")).json();
    expect(p1.items.map((r: { msg: string }) => r.msg)).toEqual(["line 4", "line 3", "line 2"]);
    const p2 = await (await call(`/api/dev/logs?limit=3&level=info&cursor=${p1.nextCursor}`)).json();
    expect(p2.items.map((r: { msg: string }) => r.msg)).toEqual(["line 1", "line 0"]);
    expect(p2.nextCursor).toBeNull();
    expect((await (await call("/api/dev/logs?q=BOOM")).json()).items).toHaveLength(1);
  });
});

describe("/api/docs", () => {
  test("needs a signed-in user; serves the spec and the UI", async () => {
    const { call } = await boot();
    const anon = { "x-role": "" };
    expect((await call("/api/docs", { headers: anon })).status).toBe(401);
    expect((await call("/api/docs/json", { headers: anon })).status).toBe(401);
    sessions.sessions.set("sid=1", { userId: "u1", role: "user", banned: false });
    const as = { "x-role": "", cookie: "sid=1" };
    const ui = await call("/api/docs", { headers: as });
    expect(ui.status).toBe(200);
    expect(ui.headers.get("content-security-policy")).toContain("cdn.jsdelivr.net");
    const spec = await (await call("/api/docs/json", { headers: as })).json();
    expect(Object.keys(spec.paths)).toContain("/api/dev/info");
  });

  test("a pending account gets 403 account_pending", async () => {
    const { call } = await boot();
    sessions.sessions.set("sid=p", { userId: "u2", role: "user", banned: false, pending: true });
    const res = await call("/api/docs", { headers: { "x-role": "", cookie: "sid=p" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("account_pending");
  });
});
