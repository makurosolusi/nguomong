import { describe, expect, test } from "bun:test";
import { createTestApp } from "../../server/app.fixtures";
import { ApiErrorBodySchema, AssetsViewSchema, MetaSchema, ReadySchema, SpeechEventSchema } from "../../shared/ops.schema";
import { SpeechRequestSchema } from "../../shared/tts.schema";
import { parseAssets, parseMeta, parseReady, speechPayload } from "../features/playground/lib/api";
import { DEFAULT_SETTINGS } from "../features/playground/lib/settings";
import { SseParser } from "../features/playground/lib/sse";
import { createMockApp } from "./mock-server";

type Call = (path: string, init?: RequestInit) => Promise<Response>;

const post = (call: Call, body: unknown, headers: Record<string, string> = {}) =>
  call("/v1/audio/speech", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

const mock = (opts?: Parameters<typeof createMockApp>[0]): Call => {
  const app = createMockApp(opts);
  return (path, init) => app.handle(new Request(`http://localhost${path}`, init));
};

/** The same contract checks run against the real API and the dev mock, so the mock cannot drift. */
const targets: [string, () => Call][] = [
  ["real API", () => createTestApp().call],
  ["dev mock", () => mock()],
];

describe("client payload", () => {
  test("speechPayload satisfies the server's request schema in both modes", () => {
    for (const mode of ["sse", "file"] as const) {
      const body = speechPayload("Halo dunia.", { ...DEFAULT_SETTINGS, seed: 7 }, mode);
      expect(SpeechRequestSchema.safeParse(body).success).toBe(true);
    }
  });
});

for (const [name, make] of targets) {
  describe(`${name} contract`, () => {
    test("GET /api/meta matches the schema and the client parser accepts it", async () => {
      const json: unknown = await (await make()("/api/meta")).json();
      expect(MetaSchema.safeParse(json).success).toBe(true);
      const meta = parseMeta(json);
      expect(meta?.voices).toHaveLength(10);
      expect(meta?.limits.maxInput).toBe(4096);
    });

    test("GET /api/ready reports aggregate assets and the engine", async () => {
      const res = await make()("/api/ready");
      expect(res.status).toBe(200);
      const json: unknown = await res.json();
      expect(ReadySchema.safeParse(json).success).toBe(true);
      expect(parseReady(json)).toMatchObject({ ready: true, assets: { state: "ready" }, engine: { state: "ready" } });
    });

    test("SSE speech: headers, then chunk events before their audio, then done", async () => {
      const input = "Halo dunia. Apa kabar hari ini?";
      const res = await post(make(), { ...speechPayload(input, DEFAULT_SETTINGS, "sse"), voice: "F1" });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      expect(Number(res.headers.get("x-queue-ms"))).toBeGreaterThanOrEqual(0);
      expect(res.headers.get("x-audio-sample-rate")).toBe("24000");
      expect(res.headers.get("x-request-id")).toBeTruthy();

      const events = new SseParser().push(`${await res.text()}\n\n`).map((e) => SpeechEventSchema.parse(JSON.parse(e.data)));
      const types = events.map((e) => e.type);
      expect(types[0]).toBe("nguomong.chunk");
      expect(types.at(-1)).toBe("speech.audio.done");
      expect(types).toContain("speech.audio.delta");
      const chunks = events.flatMap((e) => (e.type === "nguomong.chunk" ? [e] : []));
      expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
      expect(chunks[0]?.start_ms).toBe(0);
      // offsets are contiguous over the original input
      expect(chunks[0]?.char_start).toBe(0);
      expect(chunks.at(-1)?.char_end).toBe(input.length);
      chunks.forEach((c, i) => i > 0 && expect(c.char_start).toBe(chunks[i - 1]?.char_end));
    });

    test("invalid input answers {error:{message,type,param,code}}", async () => {
      const res = await post(make(), { ...speechPayload("x", DEFAULT_SETTINGS, "file"), speed: 9 });
      expect(res.status).toBe(400);
      const err = ApiErrorBodySchema.parse(await res.json()).error;
      expect(err).toMatchObject({ type: "invalid_request_error", param: "speed" });
    });
  });
}

describe("dev mock states", () => {
  test("warming: missing, then downloading with progress, then loading and ready", async () => {
    let t = 1_000;
    const call = mock({ warm: true, now: () => t });
    const body = async () => ReadySchema.parse(await (await call("/api/ready")).json());

    const idle = await call("/api/ready");
    expect(idle.status).toBe(503);
    expect(ReadySchema.parse(await idle.json()).assets.state).toBe("missing");

    expect((await call("/api/assets/pull", { method: "POST" })).status).toBe(202);
    t += 5_000;
    const downloading = await body();
    expect(downloading.assets.state).toBe("downloading");
    expect(downloading.assets.bytesDone).toBeGreaterThan(0);
    expect(downloading.assets.etaSec).toBeGreaterThan(0);
    expect(downloading.ready).toBe(false);

    t += 18_000; // 401 MB at 18 MB/s is done after ~22 s; the engine then loads for 2.5 s
    const loading = await body();
    expect(loading.assets.ready).toBe(true);
    expect(loading.engine.state).toBe("loading");

    t += 10_000;
    expect((await call("/api/ready")).status).toBe(200);
  });

  test("asset events carry the assets object as unnamed data frames", async () => {
    const res = await mock({ warm: true })("/api/assets/events");
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = new SseParser().push(new TextDecoder().decode((await reader.read()).value));
    await reader.cancel();
    expect(first[0]?.event).toBe("message");
    expect(AssetsViewSchema.safeParse(JSON.parse(first[0]?.data ?? "")).success).toBe(true);
    expect(parseAssets(JSON.parse(first[0]?.data ?? ""))?.state).toBe("missing");
  });

  test("not ready, busy and unauthorized speech errors keep the contract shape", async () => {
    const payload = speechPayload("Halo.", DEFAULT_SETTINGS, "file");
    const notReady = await post(mock({ warm: true }), payload);
    expect(notReady.status).toBe(503);
    expect(ApiErrorBodySchema.parse(await notReady.json()).error.code).toBe("model_not_ready");

    const busy = await post(mock({ busy: true }), payload);
    expect(busy.status).toBe(429);
    expect(busy.headers.get("retry-after")).toBe("2");
    expect(ApiErrorBodySchema.parse(await busy.json()).error.code).toBe("server_busy");

    const locked = mock({ auth: true });
    expect((await post(locked, payload)).status).toBe(401);
    expect((await post(locked, payload, { Authorization: "Bearer test" })).status).toBe(200);
  });
});
