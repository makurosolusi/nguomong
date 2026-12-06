import { describe, expect, test } from "bun:test";
import { createTestApp, FakeEngine } from "./app.fixtures";

const INPUT = `Selamat pagi semuanya. ${"Hari ini cuaca sangat cerah sekali dan kita akan belajar bersama. ".repeat(14)}`;
const body = { model: "tts-1", input: INPUT, voice: "alloy" };
const tick = () => new Promise((r) => setTimeout(r, 20));

const lines = (logs: string[]) => logs.map((l) => JSON.parse(l) as Record<string, unknown>);
const post = (ac: AbortController) =>
  new Request("http://localhost/v1/audio/speech", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ac.signal,
  });

describe("client cancel", () => {
  test("stop before the first chunk: one info line, 499 access log, no error", async () => {
    const engine = new FakeEngine(true);
    const { app, logs } = createTestApp({ engine });
    const ac = new AbortController();
    const pending = app.handle(post(ac));
    await tick();
    ac.abort();
    const res = await pending;
    expect(res.status).toBe(499);
    const all = lines(logs);
    expect(all.filter((l) => l.level === "error")).toHaveLength(0);
    const cancelled = all.filter((l) => l.msg === "request cancelled");
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]).toMatchObject({ level: "info", chunks: 0, requestId: expect.any(String), ms: expect.any(Number) });
    expect(all.find((l) => l.msg === "request")).toMatchObject({ status: 499 });
    expect(logs.join("\n")).not.toContain("Selamat pagi");
  });

  test("stop mid-stream: one info line with chunks done and status 499", async () => {
    const engine = new FakeEngine(true);
    const { speech, logs } = createTestApp({ engine });
    const pending = speech(body);
    await tick();
    engine.release(0);
    const res = await pending;
    expect(res.status).toBe(200);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.cancel();
    await tick();
    const all = lines(logs);
    expect(all.filter((l) => l.level === "error")).toHaveLength(0);
    const cancelled = all.filter((l) => l.msg === "request cancelled");
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]).toMatchObject({ level: "info", chunks: 1, status: 499, requestId: expect.any(String) });
    expect(engine.aborted).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toContain("Selamat pagi");
  });
});
