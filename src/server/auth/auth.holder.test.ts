import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { ConfigRuntime, memorySettingsStore } from "../config";
import { migrate, openDb, schema, type AppDb } from "../db";
import { createLogger } from "../logger";
import { authPlugin, AuthHolder, type AuthHolderConfig } from "./auth.holder";
import { effectiveBaseUrl, googleRedirectUri } from "../http/base-url";
import { noClaimPort, type ClaimPort } from "./claim-port";

const BASE = "http://localhost:3000";
const PASSWORD = "correct horse battery"; // test-only
const BASE_CFG: AuthHolderConfig = { baseUrl: BASE, trustedOrigins: [], disableSignup: false, rateLimitEnabled: false };

const dbs: AppDb[] = [];
const lines: string[] = [];
const logger = createLogger({ level: "info", format: "json", write: (l) => void lines.push(l) });

function setup(cfg: Partial<AuthHolderConfig> = {}, extra: { claim?: ClaimPort; rateLimit?: { window: number; max: number } } = {}) {
  const db = openDb(":memory:");
  dbs.push(db);
  migrate(db);
  const holder = new AuthHolder({ ...BASE_CFG, ...cfg }, { db, logger, secret: "x".repeat(40), ...extra });
  return { db, holder };
}

const post = (holder: AuthHolder, path: string, body: unknown, ip = "10.0.0.1", headers: Record<string, string> = {}) =>
  holder.handler(
    new Request(`${BASE}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, ...headers }, body: JSON.stringify(body) }),
    ip,
  );
const signUp = (holder: AuthHolder, email = "a@example.com", ip?: string) => post(holder, "/sign-up/email", { email, password: PASSWORD, name: "A" }, ip);
const roleOf = (db: AppDb, email: string) => db.select().from(schema.user).where(eq(schema.user.email, email)).get()?.role;

afterEach(() => {
  for (const db of dbs.splice(0)) db.$client.close();
  lines.length = 0;
});

describe("sign-up and roles", () => {
  test("new signup gets role user", async () => {
    const { db, holder } = setup();
    expect((await signUp(holder)).status).toBe(200);
    expect(roleOf(db, "a@example.com")).toBe("user");
  });

  test("DISABLE_SIGNUP blocks signup", async () => {
    const { db, holder } = setup({ disableSignup: true });
    expect((await signUp(holder)).status).toBe(403);
    expect(roleOf(db, "a@example.com")).toBeUndefined();
  });

  test("banned user cannot sign in", async () => {
    const { db, holder } = setup();
    await signUp(holder);
    db.update(schema.user).set({ banned: true }).where(eq(schema.user.email, "a@example.com")).run();
    expect((await post(holder, "/sign-in/email", { email: "a@example.com", password: PASSWORD })).status).toBe(403);
  });

  test("session cookie is httpOnly and SameSite=Lax", async () => {
    const { holder } = setup();
    const cookie = (await signUp(holder)).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Secure/i);
  });

  test("cookie is Secure when BASE_URL is https", async () => {
    const { holder } = setup({ baseUrl: "https://ngm.example.com", trustedOrigins: [BASE] });
    const res = await post(holder, "/sign-up/email", { email: "a@example.com", password: PASSWORD, name: "A" });
    expect(res.headers.get("set-cookie") ?? "").toMatch(/Secure/i);
  });
});

describe("claim port", () => {
  // Spike (2026-12-06): AsyncLocalStorage opened in runInClaimContext is visible inside better-auth's user.create.before/after hooks under Bun.
  test("AsyncLocalStorage context set around the handler is visible in database hooks", async () => {
    const als = new AsyncLocalStorage<{ lease: string }>();
    const seen: (string | undefined)[] = [];
    const claim: ClaimPort = {
      ...noClaimPort,
      runInClaimContext: (_req, fn) => als.run({ lease: "L1" }, fn),
      beforeUserCreate: async () => (seen.push(als.getStore()?.lease), { role: "super_admin" }),
      afterUserCreate: async () => void seen.push(als.getStore()?.lease),
    };
    const { db, holder } = setup({}, { claim });
    expect((await signUp(holder)).status).toBe(200);
    expect(seen).toEqual(["L1", "L1"]);
    expect(roleOf(db, "a@example.com")).toBe("super_admin");
  });

  test("beforeUserCreate throwing creates no user", async () => {
    const claim: ClaimPort = { ...noClaimPort, beforeUserCreate: async () => { throw new Error("not eligible"); } };
    const { db, holder } = setup({}, { claim });
    expect((await signUp(holder)).status).toBeGreaterThanOrEqual(400);
    expect(roleOf(db, "a@example.com")).toBeUndefined();
  });

  test("allowAuthRequest can refuse a request", async () => {
    const claim: ClaimPort = { ...noClaimPort, allowAuthRequest: async () => new Response("no", { status: 503 }) };
    const { holder } = setup({}, { claim });
    expect((await signUp(holder)).status).toBe(503);
  });

  test("DISABLE_SIGNUP still lets the claimer through", async () => {
    const claim: ClaimPort = { ...noClaimPort, beforeUserCreate: async () => ({ role: "super_admin" }) };
    const { db, holder } = setup({ disableSignup: true }, { claim });
    expect((await signUp(holder)).status).toBe(200);
    expect(roleOf(db, "a@example.com")).toBe("super_admin");
  });
});

describe("google hot reload", () => {
  const social = (holder: AuthHolder) => post(holder, "/sign-in/social", { provider: "google", callbackURL: "/" });

  test("rebuild with credentials enables Google sign-in without restart", async () => {
    const { holder } = setup();
    expect((await social(holder)).status).toBeGreaterThanOrEqual(400);
    holder.rebuild({ ...BASE_CFG, googleClientId: "cid", googleClientSecret: "csecret" });
    const res = await social(holder);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toStartWith("https://accounts.google.com/");
  });

  test("watch() rebuilds on a ConfigRuntime reload of GOOGLE_* settings", async () => {
    const { holder } = setup();
    const store = memorySettingsStore();
    const rt = new ConfigRuntime({ flags: { autoEnvFile: false }, env: { BASE_URL: BASE } });
    await rt.withSettings(store);
    holder.watch(rt);
    await store.set("GOOGLE_CLIENT_ID", "cid");
    await store.set("GOOGLE_CLIENT_SECRET", "csecret");
    await rt.reload();
    expect((await social(holder)).status).toBe(200);
  });

  test("credentials with only an id do not enable Google", async () => {
    const { holder } = setup({ googleClientId: "cid" });
    expect((await social(holder)).status).toBeGreaterThanOrEqual(400);
  });
});

describe("request hardening", () => {
  test("spoofed X-Forwarded-For does not dodge the rate limit", async () => {
    const { holder } = setup({ rateLimitEnabled: true }, { rateLimit: { window: 60, max: 3 } });
    const get = (ip: string, spoof: string) =>
      holder.handler(new Request(`${BASE}/api/auth/get-session`, { headers: { "x-forwarded-for": spoof, "cf-connecting-ip": spoof, "x-real-ip": spoof } }), ip);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await get("10.0.0.1", `203.0.113.${i}`)).status);
    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.slice(3)).toEqual([429, 429]);
    expect((await get("10.0.0.2", "203.0.113.1")).status).toBe(200);
  });

  test("/api/auth/admin/* answers 404 and never reaches better-auth", async () => {
    const { holder } = setup();
    for (const path of ["/admin/list-users", "/admin/set-role", "/admin/impersonate-user"]) {
      expect((await holder.handler(new Request(`${BASE}/api/auth${path}`), "10.0.0.1")).status).toBe(404);
    }
  });

  test("authPlugin mounts /api/auth/* on an Elysia app with JSON bodies intact", async () => {
    const { db, holder } = setup();
    const ctx = { config: { trustProxy: false }, socketIp: () => "10.0.0.9" } as never;
    const app = new Elysia();
    authPlugin(holder)(app, ctx);
    const res = await app.handle(new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: "p@example.com", password: PASSWORD, name: "P" }),
    }));
    expect(res.status).toBe(200);
    expect(roleOf(db, "p@example.com")).toBe("user");
  });
});

describe("mail", () => {
  test("without SMTP the verification link is logged with a marker", async () => {
    const { holder } = setup();
    expect(holder.smtpConfigured).toBe(false);
    await signUp(holder);
    const line = lines.map((l) => JSON.parse(l) as Record<string, string>).find((l) => l.kind === "verify-email");
    expect(line?.msg).toContain("SMTP not configured");
    expect(line?.link).toContain("/api/auth/verify-email?token=");
    expect(lines.join("\n")).not.toContain(PASSWORD);
  });

  test("rebuild picks up SMTP settings", () => {
    const { holder } = setup();
    holder.rebuild({ ...BASE_CFG, smtpHost: "smtp.example.com" });
    expect(holder.smtpConfigured).toBe(true);
  });
});

describe("delete account", () => {
  const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const del = (holder: AuthHolder, cookie: string) => post(holder, "/delete-user", {}, "10.0.0.1", { cookie });

  test("a user deletes their own account: row gone, audited", async () => {
    const { db, holder } = setup();
    const cookie = cookieOf(await signUp(holder, "gone@example.com"));
    expect((await del(holder, cookie)).status).toBe(200);
    expect(roleOf(db, "gone@example.com")).toBeUndefined();
    const row = db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "user.delete")).get();
    expect(JSON.parse(row?.dataJson ?? "{}")).toMatchObject({ method: "self", email: "gone@example.com" });
  });

  test("the last super_admin cannot delete itself", async () => {
    const claim: ClaimPort = { ...noClaimPort, beforeUserCreate: async () => ({ role: "super_admin" }) };
    const { db, holder } = setup({}, { claim });
    const cookie = cookieOf(await signUp(holder, "boss@example.com"));
    const res = await del(holder, cookie);
    expect(res.status).toBe(409);
    expect(roleOf(db, "boss@example.com")).toBe("super_admin");
  });
});

describe("google redirect_uri", () => {
  const google = { googleClientId: "fake-client-id.apps.googleusercontent.com", googleClientSecret: "fake-secret" };
  const redirectOf = async (holder: AuthHolder, origin: string, headers: Record<string, string> = {}) => {
    const res = await holder.handler(
      new Request(`${origin}/api/auth/sign-in/social`, { method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify({ provider: "google", callbackURL: "/" }) }),
      "10.0.0.1",
    );
    expect(res.status).toBe(200);
    const url = ((await res.json()) as { url: string }).url;
    return new URL(url).searchParams.get("redirect_uri");
  };

  test("without BASE_URL the redirect_uri is the displayed one, whichever loopback host the browser used", async () => {
    const { holder } = setup({ ...google, baseUrl: undefined });
    const shown = googleRedirectUri(effectiveBaseUrl({ baseUrl: undefined, trustProxy: false }, new Request("http://127.0.0.1:3000/")));
    expect(shown).toBe("http://localhost:3000/api/auth/callback/google");
    for (const origin of ["http://127.0.0.1:3000", "http://localhost:3000", "http://[::1]:3000"]) expect(await redirectOf(holder, origin)).toBe(shown);
  });

  test("with BASE_URL it is the configured one", async () => {
    const { holder } = setup(google);
    expect(await redirectOf(holder, "http://127.0.0.1:3000")).toBe(`${BASE}/api/auth/callback/google`);
  });

  test("behind a trusted proxy it follows X-Forwarded-Host", async () => {
    const { holder } = setup({ ...google, baseUrl: undefined, trustProxy: true });
    const r = await redirectOf(holder, "http://127.0.0.1:3000", { "x-forwarded-host": "tts.example.com", "x-forwarded-proto": "https", origin: "https://tts.example.com" });
    expect(r).toBe("https://tts.example.com/api/auth/callback/google");
  });
});
