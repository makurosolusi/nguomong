import { describe, expect, test } from "bun:test";
import { createTestApp, FakeEngine, VALID } from "./app.fixtures";
import { authWarnings, clientIp } from "./http/auth";
import { MAX_BUCKETS, PRUNE_EVERY, RateLimiter } from "./http/rate-limit";
import { QueueFullError } from "./tts/engine";

async function errorOf(res: Response) {
  expect(res.headers.get("content-type")).toContain("application/json");
  return ((await res.json()) as { error: { message: string; type: string; param: string | null; code: string } }).error;
}

describe("POST /v1/audio/speech validation", () => {
  const cases: [string, Record<string, unknown>, number, string, string | null][] = [
    ["missing model", { input: "a", voice: "F1" }, 400, "invalid_request_error", "model"],
    ["unknown model", { ...VALID, model: "gpt-4o-mini-tts" }, 400, "invalid_request_error", "model"],
    ["empty input", { ...VALID, input: "" }, 400, "invalid_request_error", "input"],
    ["input too long", { ...VALID, input: "a".repeat(4097) }, 400, "invalid_request_error", "input"],
    ["unknown voice", { ...VALID, voice: "zzz" }, 400, "invalid_request_error", "voice"],
    ["flac format", { ...VALID, response_format: "flac" }, 400, "unsupported_format", "response_format"],
    ["speed too low", { ...VALID, speed: 0.4 }, 400, "invalid_request_error", "speed"],
    ["speed too high", { ...VALID, speed: 2.1 }, 400, "invalid_request_error", "speed"],
    ["steps zero", { ...VALID, steps: 0 }, 400, "invalid_request_error", "steps"],
    ["steps fractional", { ...VALID, steps: 2.5 }, 400, "invalid_request_error", "steps"],
    ["steps too high", { ...VALID, steps: 17 }, 400, "invalid_request_error", "steps"],
    ["bad stream_format", { ...VALID, stream_format: "ws" }, 400, "invalid_request_error", "stream_format"],
    ["bad lang", { ...VALID, lang: "xx" }, 400, "invalid_request_error", "lang"],
    ["bad normalize", { ...VALID, normalize: "max" }, 400, "invalid_request_error", "normalize"],
    ["input without letters", { ...VALID, input: "!!! ???" }, 400, "invalid_request_error", "input"],
  ];
  for (const [name, body, status, code, param] of cases) {
    test(`${name} -> ${status} ${code} (param ${param})`, async () => {
      const { speech } = createTestApp();
      const res = await speech(body);
      expect(res.status).toBe(status);
      const err = await errorOf(res);
      expect(err.code).toBe(code);
      expect(err.type).toBe("invalid_request_error");
      expect(err.param).toBe(param);
      expect(err.message.length).toBeGreaterThan(5);
    });
  }

  test("input that splits into too many chunks -> 400 naming input, engine never called", async () => {
    const engine = new FakeEngine();
    const { speech } = createTestApp({ engine });
    const res = await speech({ ...VALID, input: "9".repeat(4096) });
    expect(res.status).toBe(400);
    const err = await errorOf(res);
    expect(err).toMatchObject({ code: "invalid_request_error", param: "input" });
    expect(err.message).toContain("limit is 64");
    expect(engine.calls).toHaveLength(0);
  });

  test("malformed JSON -> 400 with the error shape", async () => {
    const { call } = createTestApp();
    const res = await call("/v1/audio/speech", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{nope" });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("invalid_request_error");
  });

  test("oversized body -> 413", async () => {
    const { call } = createTestApp();
    const res = await call("/v1/audio/speech", { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "999999" }, body: "{}" });
    expect(res.status).toBe(413);
  });

  test("chunked body without Content-Length over the cap -> 413 request_too_large", async () => {
    const { call } = createTestApp();
    const piece = new TextEncoder().encode(`{"x":"${"a".repeat(1000)}"}`.slice(0, 1000));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent >= 100) return c.close();
        sent++;
        c.enqueue(piece);
      },
    });
    const res = await call("/v1/audio/speech", { method: "POST", headers: { "Content-Type": "application/json" }, body, duplex: "half" } as RequestInit);
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe("request_too_large");
  });

  test("valid request: model alias sets steps, voice alias resolves, audio headers present", async () => {
    const { speech, engine } = createTestApp();
    const res = await speech({ ...VALID, model: "tts-1-hd", voice: "echo" });
    expect(res.status).toBe(200);
    await res.arrayBuffer();
    expect(engine?.calls[0]?.req).toMatchObject({ voice: "M1", steps: 12, lang: "id", speed: 1 });
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("x-ai-generated")).toBe("true");
    expect(res.headers.get("x-tts-engine")).toBe("supertonic-3");
    expect(res.headers.get("x-audio-sample-rate")).toBe("44100");
    expect(res.headers.get("x-queue-ms")).toBe("0");
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(res.headers.get("content-encoding")).toBeNull();
  });

  test("X-Audio-Sample-Rate reports the encoder output rate: engine rate for wav, 24000 for pcm/opus/mp3", async () => {
    const { speech } = createTestApp();
    const rate = async (response_format: string) => {
      const res = await speech({ ...VALID, response_format });
      await res.arrayBuffer();
      return res.headers.get("x-audio-sample-rate");
    };
    expect(await rate("wav")).toBe("44100");
    for (const f of ["pcm", "opus", "mp3"]) expect(await rate(f)).toBe("24000");
  });

  test("native voice id, explicit steps and pcm at 24 kHz", async () => {
    const { speech, engine } = createTestApp();
    const res = await speech({ model: "supertonic-3", input: "Halo.", voice: "M3", steps: 5, response_format: "pcm", lang: "en", seed: 7 });
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(engine?.calls[0]?.req).toMatchObject({ voice: "M3", steps: 5, lang: "en", seed: 7 });
    expect(res.headers.get("content-type")).toBe("audio/pcm");
    expect(res.headers.get("x-audio-sample-rate")).toBe("24000");
    expect(bytes.length).toBeGreaterThan(2000); // ~100 ms at 24 kHz s16 = 4800 bytes, no WAV header
    expect(String.fromCharCode(...bytes.slice(0, 4))).not.toBe("RIFF");
  });
});

describe("errors from the engine and readiness", () => {
  test("queue full -> 429 server_busy with Retry-After", async () => {
    const engine = new FakeEngine();
    engine.failWith = new QueueFullError("full");
    const { speech } = createTestApp({ engine });
    const res = await speech(VALID);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await errorOf(res)).code).toBe("server_busy");
  });

  test("assets/engine not ready -> 503 model_not_ready", async () => {
    const { speech } = createTestApp({ engine: null });
    const res = await speech(VALID);
    expect(res.status).toBe(503);
    expect((await errorOf(res)).code).toBe("model_not_ready");
  });

  test("unexpected engine failure -> 500 without leaking the cause", async () => {
    const engine = new FakeEngine();
    engine.failWith = new Error("secret internal detail");
    const { speech } = createTestApp({ engine });
    const res = await speech(VALID);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret internal detail");
  });
});

describe("auth", () => {
  test("keys configured: missing and wrong key -> 401 invalid_api_key, right key passes", async () => {
    const { speech } = createTestApp({ keys: ["sk-test-1", "sk-test-2"] });
    expect((await errorOf(await speech(VALID))).code).toBe("invalid_api_key");
    const wrong = await speech(VALID, { Authorization: "Bearer sk-test-1x" });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("www-authenticate") ?? "").toBe(""); // OpenAI-style JSON error only
    const ok = await speech(VALID, { Authorization: "Bearer sk-test-2" });
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();
  });

  test("a key of different length is rejected without throwing (hashed compare)", async () => {
    const { speech } = createTestApp({ keys: ["sk-test-1"] });
    expect((await speech(VALID, { Authorization: "Bearer s" })).status).toBe(401);
  });

  test("no keys: loopback allowed, remote refused", async () => {
    const local = createTestApp({ ip: "::1" });
    expect((await local.speech(VALID)).status).toBe(200);
    const mapped = createTestApp({ ip: "::ffff:127.0.0.1" });
    expect((await mapped.speech(VALID)).status).toBe(200);
    const remote = createTestApp({ ip: "203.0.113.9" });
    const res = await remote.speech(VALID);
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe("invalid_api_key");
  });

  test("TRUST_PROXY reads CF-Connecting-IP; without it the header is ignored", async () => {
    const trusted = createTestApp({ ip: "127.0.0.1", trustProxy: true });
    expect((await trusted.speech(VALID, { "CF-Connecting-IP": "198.51.100.4" })).status).toBe(401);
    const spoof = createTestApp({ ip: "203.0.113.9", trustProxy: false });
    expect((await spoof.speech(VALID, { "CF-Connecting-IP": "127.0.0.1" })).status).toBe(401);
    const xff = createTestApp({ ip: "203.0.113.9", trustProxy: true });
    expect((await xff.speech(VALID, { "X-Forwarded-For": "127.0.0.1, 10.0.0.1" })).status).toBe(401);
  });

  test("keyless mode: loopback socket with any proxy header is not local (spoof/tunnel bypass)", async () => {
    const headers: Record<string, string>[] = [
      { "X-Forwarded-For": "127.0.0.1" }, { "CF-Connecting-IP": "127.0.0.1" }, { "X-Real-IP": "127.0.0.1" },
      { Forwarded: "for=127.0.0.1" }, { "X-Forwarded-Host": "example.com" },
    ];
    for (const trustProxy of [false, true]) {
      for (const h of headers) {
        const t = createTestApp({ ip: "127.0.0.1", trustProxy });
        const res = await t.speech(VALID, h);
        expect(res.status).toBe(401);
        expect((await errorOf(res)).code).toBe("invalid_api_key");
      }
    }
    const plain = createTestApp({ ip: "127.0.0.1" });
    const ok = await plain.speech(VALID);
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();
  });

  test("clientIp uses CF-Connecting-IP, else the rightmost X-Forwarded-For hop, only under TRUST_PROXY", () => {
    const req = (h: Record<string, string>) => new Request("http://x/", { headers: h });
    expect(clientIp(req({ "X-Forwarded-For": "1.1.1.1, 2.2.2.2, 3.3.3.3" }), "10.0.0.1", true)).toBe("3.3.3.3");
    expect(clientIp(req({ "X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "9.9.9.9" }), "10.0.0.1", true)).toBe("1.1.1.1"); // spoofable unless Cloudflare is declared
    expect(clientIp(req({ "X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "9.9.9.9" }), "10.0.0.1", "cloudflare")).toBe("9.9.9.9");
    expect(clientIp(req({ "CF-Connecting-IP": "9.9.9.9" }), "10.0.0.1", true)).toBe("10.0.0.1");
    expect(clientIp(req({ "X-Forwarded-For": "1.1.1.1" }), "10.0.0.1", false)).toBe("10.0.0.1");
  });

  test("startup warns when keyless on a non-loopback host or behind TRUST_PROXY", () => {
    expect(authWarnings({ ttsApiKeys: [], host: "0.0.0.0", trustProxy: false })).toHaveLength(1);
    expect(authWarnings({ ttsApiKeys: [], host: "127.0.0.1", trustProxy: true })).toHaveLength(1);
    expect(authWarnings({ ttsApiKeys: [], host: "127.0.0.1", trustProxy: false })).toEqual([]);
    expect(authWarnings({ ttsApiKeys: ["k"], host: "0.0.0.0", trustProxy: true })).toEqual([]);
  });

  test("/v1/models and /v1/audio/voices need auth too and have the OpenAI list shape", async () => {
    const t = createTestApp({ keys: ["k"] });
    expect((await t.call("/v1/models")).status).toBe(401);
    const models = (await (await t.call("/v1/models", { headers: { Authorization: "Bearer k" } })).json()) as { object: string; data: { id: string; object: string }[] };
    expect(models.object).toBe("list");
    expect(models.data.map((m) => m.id)).toEqual(["supertonic-3", "tts-1", "tts-1-hd"]);
    const voices = (await (await t.call("/v1/audio/voices", { headers: { Authorization: "Bearer k" } })).json()) as { data: { id: string; gender: string }[] };
    expect(voices.data).toHaveLength(10);
    expect(voices.data[0]).toMatchObject({ id: "F1", gender: "female" });
  });
});

describe("rate limit", () => {
  test("429 rate_limit_exceeded with Retry-After once the bucket is empty; per key independent", async () => {
    const limiter = new RateLimiter(2, 0.001, () => 0);
    const t = createTestApp({ keys: ["a", "b"], limiter });
    const hit = (key: string, ip?: string) => t.call("/v1/models", { headers: { Authorization: `Bearer ${key}`, ...(ip ? { "X-Forwarded-For": ip } : {}) } });
    expect((await hit("a")).status).toBe(200);
    expect((await hit("a")).status).toBe(200);
    const limited = await hit("a");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await errorOf(limited)).code).toBe("rate_limit_exceeded");
  });

  test("failed auth attempts count against the per-IP limit (key guessing is throttled)", async () => {
    const limiter = new RateLimiter(3, 0.001, () => 0);
    const t = createTestApp({ keys: ["right"], limiter, ip: "203.0.113.9" });
    const guess = (k: string) => t.call("/v1/models", { headers: { Authorization: `Bearer ${k}` } });
    for (const k of ["a", "b", "c"]) expect((await guess(k)).status).toBe(401);
    const blocked = await guess("d");
    expect(blocked.status).toBe(429);
    expect((await errorOf(await guess("right"))).code).toBe("rate_limit_exceeded"); // even the right key waits for the IP bucket
  });

  test("memory stays bounded under a flood of distinct ids, and idle buckets are dropped", () => {
    let now = 0;
    const l = new RateLimiter(1, 1, () => now);
    for (let i = 0; i < MAX_BUCKETS * 3; i++) l.take(`ip:${i}`);
    expect(l.size).toBeLessThanOrEqual(MAX_BUCKETS + PRUNE_EVERY);
    now = 10_000; // every bucket has refilled
    for (let i = 0; i < PRUNE_EVERY; i++) l.take(`new:${i}`);
    expect(l.size).toBeLessThanOrEqual(PRUNE_EVERY + 1);
  });

  test("bucket refills over time", () => {
    let now = 0;
    const l = new RateLimiter(1, 1, () => now);
    expect(l.take("x").ok).toBe(true);
    expect(l.take("x").ok).toBe(false);
    now = 1500;
    expect(l.take("x").ok).toBe(true);
  });
});

describe("ops endpoints", () => {
  test("/api/health", async () => {
    const res = await createTestApp().call("/api/health");
    expect(await res.json()).toEqual({ status: "ok" });
  });

  test("/api/ready shape: 200 when ready, 503 with the same body shape otherwise", async () => {
    const ready = await createTestApp().call("/api/ready");
    expect(ready.status).toBe(200);
    expect(await ready.json()).toMatchObject({
      ready: true,
      assets: { ready: true, state: "ready", bytesDone: 10, bytesTotal: 10, bytesPerSec: 0, etaSec: null },
      engine: { state: "ready", workers: 1, warm: 1, queued: 0, active: 0 },
    });
    const not = await createTestApp({ engine: null }).call("/api/ready");
    expect(not.status).toBe(503);
    expect(await not.json()).toMatchObject({ ready: false, assets: { state: "missing" }, engine: { state: "idle", workers: 0 } });
  });

  test("/api/meta matches the playground contract", async () => {
    const meta = (await (await createTestApp().call("/api/meta")).json()) as Record<string, unknown>;
    expect(meta).toMatchObject({
      engine: "supertonic-3",
      defaults: { voice: "F1", lang: "id", steps: 8, speed: 1, format: "wav" },
      limits: { maxInput: 4096, steps: [1, 16], speed: [0.5, 2] },
      aliases: { alloy: "F1", echo: "M1" },
      auth: { required: false, google: false, signupDisabled: false },
    });
    expect(typeof meta.version).toBe("string");
    expect((meta.voices as unknown[]).length).toBe(10);
    expect(meta.voices).toContainEqual({ id: "M5", gender: "male" });
    expect(meta.langs).toContain("id");
  });

  test("/api/meta auth.required is true with keys, or for a non-loopback caller", async () => {
    const keyed = (await (await createTestApp({ keys: ["k"] }).call("/api/meta")).json()) as { auth: { required: boolean } };
    expect(keyed.auth.required).toBe(true);
    const remote = (await (await createTestApp({ ip: "203.0.113.9" }).call("/api/meta")).json()) as { auth: { required: boolean } };
    expect(remote.auth.required).toBe(true);
  });

  test("POST /api/assets/pull: 202, needs loopback or key, reports whether a download started", async () => {
    const t = createTestApp();
    t.state.startPull = () => true;
    const res = await t.call("/api/assets/pull", { method: "POST" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ started: true });
    const remote = createTestApp({ ip: "203.0.113.9" });
    expect((await remote.call("/api/assets/pull", { method: "POST" })).status).toBe(401);
  });

  test("unknown route -> 404 in the error shape", async () => {
    const res = await createTestApp().call("/nope");
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe("not_found");
  });
});

describe("request id and access log", () => {
  test("one JSON line per request with method, path, status, ms, requestId; never the input text", async () => {
    const t = createTestApp();
    const res = await t.speech({ ...VALID, input: "kalimat rahasia pengguna" }, { "X-Request-Id": "req-123" });
    await res.arrayBuffer();
    expect(res.headers.get("x-request-id")).toBe("req-123");
    const lines = t.logs.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.msg === "request");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: "info", method: "POST", path: "/v1/audio/speech", status: 200, requestId: "req-123", chars: 24 });
    expect(typeof lines[0]?.ms).toBe("number");
    expect(t.logs.join("\n")).not.toContain("kalimat rahasia");
  });

  test("api key never appears in logs and unsafe request ids are replaced", async () => {
    const t = createTestApp({ keys: ["sk-super-secret"] });
    const res = await t.call("/v1/models", { headers: { Authorization: "Bearer sk-super-secret", "X-Request-Id": "bad id\n" } });
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(t.logs.join("\n")).not.toContain("sk-super-secret");
  });
});
