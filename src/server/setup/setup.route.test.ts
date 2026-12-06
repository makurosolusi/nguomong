import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GoogleTestResultSchema, ClaimResultSchema, SetupViewSchema, WizardDraftSchema } from "../../shared/setup.schema";
import { createApp } from "../app";
import { AuthHolder } from "../auth/auth.holder";
import { instanceGate } from "../boot/gate";
import { ConfigRuntime } from "../config";
import { ensureInstanceRow, migrate, openDb, type AppDb } from "../db";
import { createLogger } from "../logger";
import { DbSettingsStore } from "../settings";
import { ServiceState } from "../tts/service/state";
import { createClaimPort } from "./claim.hooks";
import { ensureSetupToken, createTokenLimiter } from "./setup-token";
import { setupRoutes } from "./setup.route";

const PASSWORD = "correct horse battery"; // test-only
const BASE = "http://localhost:3000";
const dirs: string[] = [];
const dbs: AppDb[] = [];
afterEach(() => {
  dbs.splice(0).forEach((d) => d.$client.close());
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

async function boot(env: Record<string, string | undefined> = {}, fetchImpl?: typeof fetch, socketIp = "10.0.0.9") {
  const dir = mkdtempSync(join(tmpdir(), "ngm-setup-route-"));
  dirs.push(dir);
  const db = openDb(join(dir, "app.db"));
  dbs.push(db);
  migrate(db);
  ensureInstanceRow(db);
  const runtime = new ConfigRuntime({ flags: {}, env: { DATA_DIR: dir, NODE_ENV: "production", BASE_URL: BASE, ...env }, ctx: { compiled: false, cwd: dir, execDir: dir, isTTY: false } });
  await runtime.withSettings(new DbSettingsStore(db));
  const logs: string[] = [];
  const logger = createLogger({ level: "debug", format: "json", write: (l) => logs.push(l) });
  const claim = createClaimPort({ db, config: () => runtime.config, logger });
  const holder = new AuthHolder(runtime.config, { db, logger, secret: "x".repeat(40), claim });
  holder.watch(runtime);
  const app = createApp({
    config: { ...runtime.config, ttsApiKeys: [] }, state: new ServiceState(), logger, socketIp: () => socketIp, gate: instanceGate(db),
    plugins: [setupRoutes({ db, runtime, claim, holder, tokenLimiter: createTokenLimiter(), logger, fetch: fetchImpl })],
  });
  const token = ensureSetupToken(db, { dataDir: dir })?.token as string;
  const call = (path: string, init: RequestInit & { cookie?: string; origin?: string; json?: unknown; headers?: Record<string, string> } = {}) =>
    app.handle(new Request(`${init.origin ?? BASE}${path}`, {
      method: init.method ?? (init.json === undefined ? "GET" : "POST"),
      headers: { ...init.headers, ...(init.json === undefined ? {} : { "content-type": "application/json" }), ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    }));
  const session = async () => {
    const res = await call("/api/setup/token", { json: { token } });
    return `${/ngm_claim=[^;]+/.exec(res.headers.get("set-cookie") ?? "")?.[0]}`;
  };
  return { db, dir, runtime, logs, call, token, session };
}

describe("token exchange", () => {
  test("valid token: 204, httpOnly Lax cookie for 30 minutes, token never echoed", async () => {
    const t = await boot();
    const res = await t.call("/api/setup/token", { json: { token: t.token } });
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^ngm_claim=[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1800$/);
    expect(cookie).not.toContain(t.token);
    expect(await res.text()).toBe("");
  });

  test("Secure flag when BASE_URL is https", async () => {
    const t = await boot({ BASE_URL: "https://tts.example.com" });
    const res = await t.call("/api/setup/token", { json: { token: t.token } });
    expect(res.headers.get("set-cookie")).toContain("; Secure");
  });

  test("wrong token: 401 without the token, failed attempt logged; 6th attempt is rate limited", async () => {
    const t = await boot();
    const bad = "WRONG-WRONG-WRONG-WRONG";
    for (let i = 0; i < 5; i++) {
      const res = await t.call("/api/setup/token", { json: { token: bad } });
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain(bad);
    }
    expect(t.logs.filter((l) => l.includes("setup token attempt failed"))).toHaveLength(5);
    expect(t.logs.join("\n")).not.toContain(bad);
    const limited = await t.call("/api/setup/token", { json: { token: t.token } });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeString();
  });

  test("malformed body is a 400", async () => {
    const t = await boot();
    expect((await t.call("/api/setup/token", { json: { token: "short" } })).status).toBe(400);
  });
});

describe("base URL", () => {
  const stateUri = async (t: Awaited<ReturnType<typeof boot>>, cookie?: string, origin?: string) =>
    SetupViewSchema.parse(await (await t.call("/api/setup/state", { cookie, origin })).json()).google.redirectUri;

  test("without BASE_URL the shown redirect URI names localhost even when the browser used 127.0.0.1", async () => {
    const t = await boot({ BASE_URL: undefined });
    expect(await stateUri(t, undefined, "http://127.0.0.1:3000")).toBe("http://localhost:3000/api/auth/callback/google");
    expect(await stateUri(t, undefined, "http://[::1]:3000")).toBe("http://localhost:3000/api/auth/callback/google");
  });

  test("saving the draft makes its base URL effective for auth at once and persists it as BASE_URL", async () => {
    const t = await boot({ BASE_URL: undefined });
    const cookie = await t.session();
    const draft = { appName: "Demo", baseUrl: "http://localhost:3005", defaultLocale: "en", step: "google" };
    expect((await t.call("/api/setup/wizard", { method: "PUT", json: draft, cookie })).status).toBe(200);
    expect(t.runtime.config.baseUrl).toBe("http://localhost:3005");
    expect(await stateUri(t, cookie, "http://127.0.0.1:3000")).toBe("http://localhost:3005/api/auth/callback/google");
  });

  test("an env-locked BASE_URL wins over the draft", async () => {
    const t = await boot();
    const cookie = await t.session();
    const draft = { appName: "Demo", baseUrl: "http://localhost:3005", defaultLocale: "en", step: "google" };
    await t.call("/api/setup/wizard", { method: "PUT", json: draft, cookie });
    expect(t.runtime.config.baseUrl).toBe(BASE);
    expect(await stateUri(t, cookie)).toBe(`${BASE}/api/auth/callback/google`);
  });
});

describe("state and wizard", () => {
  test("state matches SetupView, hides the draft without a cookie and never contains the token", async () => {
    const t = await boot();
    const anon = await t.call("/api/setup/state");
    const view = SetupViewSchema.parse(await anon.json());
    expect(view).toMatchObject({ state: "unclaimed", claimMode: "token", claimSession: false, wizard: null, ownerHint: null });
    expect(view.tokenFile).toBe(join(t.dir, "setup-token.txt"));
    expect(view.google).toEqual({ configured: false, fromEnv: false, redirectUri: `${BASE}/api/auth/callback/google` });
    const cookie = await t.session();
    const body = await (await t.call("/api/setup/state", { cookie })).text();
    expect(SetupViewSchema.parse(JSON.parse(body)).claimSession).toBe(true);
    expect(body).not.toContain(t.token);
  });

  test("wizard needs the claim cookie, stores the draft and survives a new session", async () => {
    const t = await boot();
    const draft = { appName: "Demo", baseUrl: "https://tts.example.com", defaultLocale: "id", step: "google" };
    expect((await t.call("/api/setup/wizard")).status).toBe(401);
    expect((await t.call("/api/setup/wizard", { method: "PUT", json: draft })).status).toBe(401);
    const cookie = await t.session();
    expect((await t.call("/api/setup/wizard", { cookie })).status).toBe(200);
    const put = await t.call("/api/setup/wizard", { method: "PUT", json: draft, cookie });
    expect(WizardDraftSchema.parse(await put.json())).toEqual(draft as never);
    const again = await t.call("/api/setup/wizard", { cookie: await t.session() });
    expect(WizardDraftSchema.parse(await again.json())).toEqual(draft as never);
    expect((await t.call("/api/setup/wizard", { method: "PUT", json: { ...draft, baseUrl: "not a url" }, cookie })).status).toBe(400);
  });
});

describe("google", () => {
  const creds = { clientId: "1234567890-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret-value-123" };

  test("saves credentials to settings, reloads the runtime and the state reports configured", async () => {
    const t = await boot();
    const cookie = await t.session();
    const res = await t.call("/api/setup/wizard/google", { method: "PUT", json: creds, cookie });
    expect(res.status).toBe(204);
    expect(t.runtime.config.googleClientId).toBe(creds.clientId);
    expect(t.runtime.config.googleClientSecret).toBe(creds.clientSecret);
    const view = SetupViewSchema.parse(await (await t.call("/api/setup/state", { cookie })).json());
    expect(view.google).toMatchObject({ configured: true, fromEnv: false });
    expect(JSON.stringify(view)).not.toContain(creds.clientSecret);
  });

  test("env-locked credentials: 409, nothing saved, state says fromEnv", async () => {
    const t = await boot({ GOOGLE_CLIENT_ID: "env-client-id-123", GOOGLE_CLIENT_SECRET: "env-client-secret-123" });
    const cookie = await t.session();
    const res = await t.call("/api/setup/wizard/google", { method: "PUT", json: creds, cookie });
    expect(res.status).toBe(409);
    expect(t.runtime.config.googleClientId).toBe("env-client-id-123");
    const view = SetupViewSchema.parse(await (await t.call("/api/setup/state", { cookie })).json());
    expect(view.google.fromEnv).toBe(true);
  });

  const googleFetch = (status: number, body: unknown): typeof fetch => (async () => Response.json(body, { status })) as unknown as typeof fetch;

  test("test: invalid_grant is ok, invalid_client is bad", async () => {
    const ok = await boot({ GOOGLE_CLIENT_ID: "env-client-id-123", GOOGLE_CLIENT_SECRET: "env-client-secret-123" }, googleFetch(400, { error: "invalid_grant" }));
    const r1 = GoogleTestResultSchema.parse(await (await ok.call("/api/setup/google/test", { method: "POST", cookie: await ok.session(), json: {} })).json());
    expect(r1.ok).toBe(true);
    const bad = await boot({ GOOGLE_CLIENT_ID: "env-client-id-123", GOOGLE_CLIENT_SECRET: "env-client-secret-123" }, googleFetch(401, { error: "invalid_client" }));
    const r2 = GoogleTestResultSchema.parse(await (await bad.call("/api/setup/google/test", { method: "POST", cookie: await bad.session(), json: {} })).json());
    expect(r2.ok).toBe(false);
    expect(r2.message).toContain("invalid_client");
  });

  test("test: sends a dummy code to Google's token endpoint and reports a timeout", async () => {
    let seen: { url: string; body: string } | undefined;
    const slow = (async (url: string, init: RequestInit) => {
      seen = { url, body: String(init.body) };
      throw new DOMException("timed out", "TimeoutError");
    }) as unknown as typeof fetch;
    const t = await boot({ GOOGLE_CLIENT_ID: "env-client-id-123", GOOGLE_CLIENT_SECRET: "env-client-secret-123" }, slow);
    const r = GoogleTestResultSchema.parse(await (await t.call("/api/setup/google/test", { method: "POST", cookie: await t.session(), json: {} })).json());
    expect(r.ok).toBe(false);
    expect(r.message).toContain("in time");
    expect(seen?.url).toBe("https://oauth2.googleapis.com/token");
    expect(seen?.body).toContain("grant_type=authorization_code");
    expect(seen?.body).toContain(encodeURIComponent(`${BASE}/api/auth/callback/google`));
  });

  test("test without saved credentials explains what to do", async () => {
    const t = await boot();
    const r = GoogleTestResultSchema.parse(await (await t.call("/api/setup/google/test", { method: "POST", cookie: await t.session(), json: {} })).json());
    expect(r.ok).toBe(false);
  });
});

describe("claim", () => {
  const body = { name: "Owner", email: "owner@example.com", password: PASSWORD };

  test("password claim needs the cookie; with it the owner is signed in and everything setup turns 404", async () => {
    const t = await boot();
    expect((await t.call("/api/setup/claim/password", { json: body })).status).toBe(401);
    const cookie = await t.session();
    const res = await t.call("/api/setup/claim/password", { json: body, cookie });
    expect(res.status).toBe(200);
    expect(ClaimResultSchema.parse(await res.json())).toEqual({ redirect: "/dev" });
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("better-auth.session_token="))).toBe(true);
    expect(cookies.some((c) => /^ngm_claim=; .*Max-Age=0/.test(c))).toBe(true);

    for (const [method, path] of [["GET", "/api/setup/state"], ["GET", "/api/setup/wizard"], ["POST", "/api/setup/token"], ["POST", "/api/setup/claim/password"], ["GET", "/api/setup/assets/events"]] as const) {
      const r = await t.call(path, { method, json: method === "POST" ? body : undefined, cookie });
      expect(`${method} ${path} ${r.status}`).toBe(`${method} ${path} 404`);
    }
  });

  test("two concurrent claims: one wins, the other is refused", async () => {
    const t = await boot();
    const cookie = await t.session();
    const attempts = await Promise.all([
      t.call("/api/setup/claim/password", { json: body, cookie }),
      t.call("/api/setup/claim/password", { json: { ...body, email: "second@example.com" }, cookie }),
    ]);
    const statuses = attempts.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([403, 404, 409]).toContain(statuses[1] as number); // never a second 200: a late sign-up is not the owner
    expect(t.db.$client.query("select count(*) as n from user where role = 'super_admin'").get()).toEqual({ n: 1 });
  });
});

describe("first_login over a same-host tunnel", () => {
  const dev = { NODE_ENV: "development", CLAIM_MODE: "first-login" };
  const body = { name: "Owner", email: "owner@example.com", password: PASSWORD };
  const tunnel = { "x-forwarded-for": "203.0.113.7" };

  test("a direct loopback request has access; the same peer with any proxy header does not", async () => {
    const t = await boot(dev, undefined, "127.0.0.1");
    expect((await t.call("/api/setup/wizard")).status).toBe(200);
    expect((await t.call("/api/setup/wizard", { headers: tunnel })).status).toBe(401);
    expect((await t.call("/api/setup/wizard", { headers: { "cf-connecting-ip": "203.0.113.7" } })).status).toBe(401);
  });

  test("a tunnelled password claim is refused and does not claim the instance", async () => {
    const t = await boot(dev, undefined, "127.0.0.1");
    const res = await t.call("/api/setup/claim/password", { json: body, headers: tunnel });
    expect(res.status).toBe(401);
    expect(t.db.$client.query("select count(*) as n from user").get()).toEqual({ n: 0 });
    expect((await t.call("/api/setup/claim/password", { json: body })).status).toBe(200);
  });
});

describe("assets", () => {
  test("events and pull need the claim cookie", async () => {
    const t = await boot();
    expect((await t.call("/api/setup/assets/events")).status).toBe(401);
    expect((await t.call("/api/setup/assets/pull", { method: "POST" })).status).toBe(401);
    const cookie = await t.session();
    const pull = await t.call("/api/setup/assets/pull", { method: "POST", cookie });
    expect(pull.status).toBe(202);
    expect(await pull.json()).toEqual({ started: false });
  });
});
