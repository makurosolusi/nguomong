import { afterEach, describe, expect, test } from "bun:test";
import { createApp } from "../app";
import { tempDb } from "../app.fixtures";
import { createLogger } from "../logger";
import { ServiceState } from "../tts/service/state";
import { csrfGuard } from "./csrf";
import { instanceGate, INSTANCE_NOT_CLAIMED } from "./gate";

const KEY = "sk-test-config-key"; // test-only
const BASE = "http://localhost:3000";
const dbs: ReturnType<typeof tempDb>[] = [];
afterEach(() => dbs.splice(0).forEach((d) => d.$client.close()));

function setup(opts: { claimed?: boolean; keys?: string[]; onClaimed?: () => void } = {}) {
  const db = tempDb();
  dbs.push(db);
  db.$client.exec(`insert or ignore into instance_state (id, state) values (1, 'unclaimed')`);
  if (opts.claimed) db.$client.exec("update instance_state set state = 'claimed' where id = 1");
  const app = createApp({
    config: { ttsApiKeys: opts.keys ?? [], nodeEnv: "production", trustProxy: false, defaultTtsLang: "id", ttsDefaultSteps: 8, ttsVoiceAliases: {}, baseUrl: BASE },
    state: new ServiceState(), logger: createLogger({ level: "silent", format: "json" }), socketIp: () => "10.0.0.9",
    gate: instanceGate(db, opts.onClaimed),
    plugins: [(a) => void a.get("/api/setup/state", () => "setup").get("/api/auth/ping", () => "auth").get("/api/admin/stats", () => "admin").get("/api/session", () => "session")],
  });
  return { db, call: (path: string, init: RequestInit = {}) => app.handle(new Request(`${BASE}${path}`, init)) };
}

describe("instance gate while unclaimed", () => {
  test.each(["/api/health", "/api/ready", "/api/session", "/api/setup/state", "/api/auth/ping"])("%s passes", async (path) => {
    // /api/ready is itself 503 while the engine loads, so look for the gate's error code rather than the status.
    expect(await (await setup().call(path)).text()).not.toContain(INSTANCE_NOT_CLAIMED);
  });

  test.each(["/api/admin/stats", "/api/dev/info", "/api/me/usage", "/api/meta", "/api/docs", "/api/assets/events", "/api/assets/pull"])("%s answers 503 INSTANCE_NOT_CLAIMED", async (path) => {
    const res = await setup().call(path);
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe(INSTANCE_NOT_CLAIMED);
  });

  test("/v1 needs a configured key (D17): none, wrong key and no configured keys are 503", async () => {
    const t = setup({ keys: [KEY] });
    expect((await t.call("/v1/models")).status).toBe(503);
    expect((await t.call("/v1/models", { headers: { authorization: "Bearer wrong" } })).status).toBe(503);
    expect((await t.call("/v1/models", { headers: { authorization: `Bearer ${KEY}` } })).status).not.toBe(503);
    expect((await setup().call("/v1/models", { headers: { authorization: `Bearer ${KEY}` } })).status).toBe(503);
  });

  test("SPA pages and unknown non-API paths are not judged", async () => {
    expect((await setup().call("/login")).status).not.toBe(503);
  });
});

describe("instance gate once claimed", () => {
  test("setup APIs are 404, everything else passes", async () => {
    const t = setup({ claimed: true });
    expect((await t.call("/api/setup/state")).status).toBe(404);
    expect((await t.call("/api/setup/token", { method: "POST" })).status).toBe(404);
    expect(await (await t.call("/api/admin/stats")).text()).toBe("admin");
    expect((await t.call("/v1/models")).status).not.toBe(503);
  });

  test("onClaimed fires once, on the first request after the claim", async () => {
    let fired = 0;
    const t = setup({ onClaimed: () => void fired++ });
    await t.call("/api/health");
    expect(fired).toBe(0);
    t.db.$client.exec("update instance_state set state = 'claimed' where id = 1");
    await t.call("/api/health");
    await t.call("/api/health");
    expect(fired).toBe(1);
  });
});

describe("csrf guard", () => {
  const guard = csrfGuard(() => ({ baseUrl: BASE, trustedOrigins: ["https://admin.example.com"] }));
  const run = (path: string, method: string, headers: Record<string, string> = {}) =>
    guard(new Request(`${BASE}${path}`, { method, headers }), undefined as never) as Response | undefined;

  test("same-origin and header-less mutating requests pass", () => {
    expect(run("/api/admin/users", "POST", { origin: BASE, "sec-fetch-site": "same-origin" })).toBeUndefined();
    expect(run("/api/dev/settings/PORT", "PUT", { "sec-fetch-site": "none" })).toBeUndefined();
    expect(run("/api/setup/token", "POST")).toBeUndefined(); // curl: no browser, no cookie ride
    expect(run("/api/me/usage", "POST", { referer: `${BASE}/app/profile` })).toBeUndefined();
  });

  test("a trusted origin passes", () => {
    expect(run("/api/admin/users", "POST", { origin: "https://admin.example.com" })).toBeUndefined();
  });

  test.each([
    ["foreign Origin", { origin: "https://evil.example" }],
    ["Origin: null", { origin: "null" }],
    ["foreign Referer", { referer: "https://evil.example/page" }],
    ["cross-site fetch metadata", { "sec-fetch-site": "cross-site", origin: BASE }],
    ["same-site fetch metadata", { "sec-fetch-site": "same-site" }],
  ])("%s is refused with 403", async (_n, headers) => {
    const res = run("/api/admin/users/u1/ban", "POST", headers);
    expect(res?.status).toBe(403);
    expect((await res?.json()).error.code).toBe("csrf_rejected");
  });

  test.each(["/api/dev/users/u/role", "/api/setup/wizard", "/api/session/stop-impersonating", "/api/me/usage"])("%s is protected", (path) => {
    expect(run(path, "DELETE", { origin: "https://evil.example" })?.status).toBe(403);
  });

  test("GET and unprotected paths are never refused", () => {
    expect(run("/api/admin/stats", "GET", { origin: "https://evil.example" })).toBeUndefined();
    expect(run("/api/auth/sign-in/email", "POST", { origin: "https://evil.example" })).toBeUndefined(); // better-auth has its own origin check
    expect(run("/v1/audio/speech", "POST", { origin: "https://evil.example" })).toBeUndefined(); // bearer-authenticated
  });
});
