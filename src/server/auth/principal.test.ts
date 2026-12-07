import { describe, expect, test } from "bun:test";
import { createTestApp, FakeAuth, tempDb, VALID } from "../app.fixtures";
import { UsageBuffer } from "../usage";

const KEY = "ngm_userkey";
const same = { "Sec-Fetch-Site": "same-origin", Cookie: "sid=ok" };

function setup(opts: Parameters<typeof createTestApp>[0] = {}) {
  const auth = new FakeAuth();
  auth.keys.set(KEY, { userId: "u1", keyId: "k1" });
  auth.keys.set("ngm_banned", { userId: "u2", keyId: "k2", banned: true });
  auth.keys.set("ngm_pending", { userId: "u2", keyId: "k3", pending: true });
  auth.keys.set("ngm_slow", { error: "rate_limited", retryAfterSec: 7 });
  auth.sessions.set("sid=ok", { userId: "u1", role: "user", banned: false });
  auth.sessions.set("sid=bad", { userId: "u2", role: "user", banned: true });
  auth.sessions.set("sid=pending", { userId: "u2", role: "user", banned: false, pending: true });
  const db = tempDb(["u1", "u2"]);
  const usage = new UsageBuffer(db);
  return { ...createTestApp({ auth, usage, ...opts }), auth, db, usage };
}
const bearer = (k: string) => ({ Authorization: `Bearer ${k}` });
const errorCode = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;

describe("resolvePrincipal", () => {
  test("config key wins and is recorded as config:<index>", async () => {
    const t = setup({ keys: ["a", "b"], nodeEnv: "production", ip: "203.0.113.5" });
    const ok = await t.speech(VALID, bearer("b"));
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();
    t.usage.flush();
    expect(t.db.$client.query("SELECT subject, user_id FROM api_usage_daily").all()).toEqual([{ subject: "config:1", user_id: null }]);
    expect((await t.speech(VALID, bearer("zzz"))).status).toBe(401);
  });

  test("user key: ok, banned owner 401, plugin rate limit 429 with Retry-After, unknown 401", async () => {
    const t = setup({ nodeEnv: "production", ip: "203.0.113.5" });
    expect((await t.call("/v1/models", { headers: bearer(KEY) })).status).toBe(200);
    const banned = await t.call("/v1/models", { headers: bearer("ngm_banned") });
    expect(banned.status).toBe(401);
    expect(await errorCode(banned)).toBe("invalid_api_key");
    const slow = await t.call("/v1/models", { headers: bearer("ngm_slow") });
    expect(slow.status).toBe(429);
    expect(slow.headers.get("retry-after")).toBe("7");
    expect(await errorCode(slow)).toBe("rate_limit_exceeded");
    expect((await t.call("/v1/models", { headers: bearer("ngm_nope") })).status).toBe(401);
  });

  test("session cookie: same-origin ok, banned 403, cross-site / missing fetch metadata / foreign Origin rejected", async () => {
    const t = setup({ nodeEnv: "production", ip: "203.0.113.5" });
    expect((await t.call("/v1/models", { headers: same })).status).toBe(200);
    expect((await t.call("/v1/models", { headers: { ...same, Origin: "http://localhost" } })).status).toBe(200);
    const banned = await t.call("/v1/models", { headers: { ...same, Cookie: "sid=bad" } });
    expect(banned.status).toBe(403);
    expect(await errorCode(banned)).toBe("account_banned");
    for (const h of [{ "Sec-Fetch-Site": "cross-site", Cookie: "sid=ok" }, { "Sec-Fetch-Site": "same-site", Cookie: "sid=ok" }, { Cookie: "sid=ok" } as Record<string, string>, { ...same, Origin: "https://evil.example" }])
      expect((await t.call("/v1/models", { headers: h })).status).toBe(401);
  });

  test("pending account: key and session both get 403 account_pending on /v1, also in development", async () => {
    for (const nodeEnv of ["production", "development"] as const) {
      const t = setup({ nodeEnv, ip: "203.0.113.5" });
      const byKey = await t.call("/v1/models", { headers: bearer("ngm_pending") });
      expect(byKey.status).toBe(403);
      expect(await errorCode(byKey)).toBe("account_pending");
      const bySession = await t.call("/v1/models", { headers: { ...same, Cookie: "sid=pending" } });
      expect(bySession.status).toBe(403);
      expect(await errorCode(bySession)).toBe("account_pending");
      const speech = await t.speech(VALID, { ...same, Cookie: "sid=pending" });
      expect(speech.status).toBe(403);
    }
  });

  test("loopback without a key: development only (D16), never with config keys", async () => {
    expect((await setup().call("/v1/models")).status).toBe(200);
    expect((await setup({ nodeEnv: "production" }).call("/v1/models")).status).toBe(401);
    expect((await setup({ nodeEnv: "test" }).call("/v1/models")).status).toBe(401);
    expect((await setup({ keys: ["a"] }).call("/v1/models")).status).toBe(401);
    expect((await setup({ ip: "203.0.113.5" }).call("/v1/models")).status).toBe(401);
  });

  test("spoofed headers: proxy headers on a loopback socket and a forged Sec-Fetch-Site with no session do not authenticate", async () => {
    const t = setup();
    for (const h of ["X-Forwarded-For", "CF-Connecting-IP", "X-Real-IP", "Forwarded", "X-Forwarded-Host"])
      expect((await t.call("/v1/models", { headers: { [h]: "127.0.0.1" } })).status).toBe(401);
    const remote = setup({ nodeEnv: "production", ip: "203.0.113.5" });
    expect((await remote.call("/v1/models", { headers: { "Sec-Fetch-Site": "same-origin", Cookie: "sid=forged" } })).status).toBe(401);
  });

  test("a non-prefixed unknown bearer on dev loopback still passes (OpenAI SDKs always send a key)", async () => {
    expect((await setup().call("/v1/models", { headers: bearer("sk-dummy") })).status).toBe(200);
  });

  test("/api/meta auth.required is false only for development loopback", async () => {
    const req = async (o: Parameters<typeof setup>[0]) => ((await (await setup(o).call("/api/meta")).json()) as { auth: { required: boolean } }).auth.required;
    expect(await req({})).toBe(false);
    expect(await req({ nodeEnv: "production" })).toBe(true);
    expect(await req({ keys: ["a"] })).toBe(true);
    expect(await req({ ip: "203.0.113.5" })).toBe(true);
  });
});

describe("usage recording from /v1/audio/speech", () => {
  test("one entry per request with chars, audio length and subject; failures count as errors", async () => {
    const t = setup({ nodeEnv: "production", ip: "203.0.113.5" });
    const ok = await t.speech({ ...VALID, response_format: "pcm" }, bearer(KEY));
    expect(ok.status).toBe(200);
    const bytes = (await ok.arrayBuffer()).byteLength;
    t.engine!.failWith = new Error("boom");
    expect((await t.speech(VALID, bearer(KEY))).status).toBeGreaterThanOrEqual(500);
    t.usage.flush();
    const row = t.db.$client.query("SELECT subject, user_id, requests, chars, audio_ms, errors FROM api_usage_daily").get() as Record<string, unknown>;
    expect(row).toMatchObject({ subject: "key:k1", user_id: "u1", requests: 2, chars: VALID.input.length * 2, errors: 1 });
    expect(Number(row.audio_ms)).toBe(Math.round((bytes / 2 / 24000) * 1000));
  });

  test("session and config callers get their own subjects; dev loopback is not recorded", async () => {
    const t = setup({ nodeEnv: "production", ip: "203.0.113.5", keys: ["cfg"] });
    await (await t.speech(VALID, { ...same })).arrayBuffer();
    await (await t.speech(VALID, bearer("cfg"))).arrayBuffer();
    const dev = setup();
    await (await dev.speech(VALID)).arrayBuffer();
    t.usage.flush();
    dev.usage.flush();
    expect((t.db.$client.query("SELECT subject FROM api_usage_daily ORDER BY subject").all() as { subject: string }[]).map((r) => r.subject)).toEqual(["config:0", "session:u1"]);
    expect(dev.db.$client.query("SELECT 1 FROM api_usage_daily").all()).toEqual([]);
  });
});
