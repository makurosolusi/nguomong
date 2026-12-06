import { describe, expect, test } from "bun:test";
import { createApp, type AppDeps } from "./app";
import { createLogger } from "./logger";
import { ServiceState } from "./tts/service/state";

function build(extra: Partial<AppDeps> = {}, baseUrl?: string) {
  const config = { ttsApiKeys: [], nodeEnv: "development" as const, trustProxy: false, defaultTtsLang: "id", ttsDefaultSteps: 8, ttsVoiceAliases: {}, baseUrl };
  const logger = createLogger({ level: "silent", format: "json", write: () => {} });
  const app = createApp({ config, state: new ServiceState(), logger, socketIp: () => "127.0.0.1", ...extra });
  return (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init));
}

describe("security headers", () => {
  test("API responses carry nosniff, frame, referrer and CSP headers, and no HSTS over http", async () => {
    const res = await build()("/api/health");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("strict-transport-security")).toBeNull();
  });

  test("error responses (404) are covered too", async () => {
    const res = await build()("/api/nope");
    expect(res.status).toBe(404);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("HSTS only when BASE_URL is https", async () => {
    expect((await build({}, "https://tts.example.com")("/api/health")).headers.get("strict-transport-security")).toContain("max-age=");
    expect((await build({}, "http://tts.example.com")("/api/health")).headers.get("strict-transport-security")).toBeNull();
  });
});

describe("request gate", () => {
  test("a gate response short-circuits routing and still gets headers and a request id", async () => {
    const call = build({ gate: (req) => (new URL(req.url).pathname === "/api/health" ? new Response("closed", { status: 503 }) : undefined) });
    const blocked = await call("/api/health");
    expect(blocked.status).toBe(503);
    expect(await blocked.text()).toBe("closed");
    expect(blocked.headers.get("x-content-type-options")).toBe("nosniff");
    expect(blocked.headers.get("x-request-id")).toBeTruthy();
    expect((await call("/api/ready")).status).toBe(503); // reaches the real route (engine not ready), not the gate
  });

  test("an async gate that returns nothing lets the request through", async () => {
    const res = await build({ gate: async () => undefined })("/api/health");
    expect(res.status).toBe(200);
  });
});

describe("plugins", () => {
  test("run in array order with the app context and can mount routes", async () => {
    const seen: string[] = [];
    const call = build({
      plugins: [
        (app, ctx) => (seen.push(`a:${ctx.config.defaultTtsLang}`), app.get("/api/probe-a", () => new Response("a"))),
        () => void seen.push("b"),
      ],
    });
    expect(seen).toEqual(["a:id", "b"]);
    expect(await (await call("/api/probe-a")).text()).toBe("a");
  });

  test("a plugin hook registered before the built-in routes applies to them", async () => {
    const call = build({
      plugins: [(app) => app.onBeforeHandle(() => new Response("guarded", { status: 401 }))],
    });
    const res = await call("/api/health");
    expect(res.status).toBe(401);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff"); // early returns from guards are covered
  });
});
