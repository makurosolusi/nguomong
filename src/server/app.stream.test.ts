import { expect, test } from "bun:test";
import { createTestApp, FakeEngine } from "./app.fixtures";

const INPUT = `Selamat pagi semuanya. ${"Hari ini cuaca sangat cerah sekali dan kita akan belajar bersama. ".repeat(14)}`;
const body = { model: "tts-1", input: INPUT, voice: "alloy" };
const tick = () => new Promise((r) => setTimeout(r, 20));
const lines = (logs: string[]) => logs.map((l) => JSON.parse(l) as Record<string, unknown>);

test("a finished body is logged once with its byte count", async () => {
  const { speech, logs } = createTestApp();
  const res = await speech(body);
  const bytes = (await res.arrayBuffer()).byteLength;
  const done = lines(logs).filter((l) => l.msg === "response complete");
  expect(done).toHaveLength(1);
  expect(done[0]).toMatchObject({ level: "info", bytes, chunks: expect.any(Number), requestId: expect.any(String) });
});

test("a stream that dies after the headers is an error line, not a silent truncated 200", async () => {
  const engine = new FakeEngine(true);
  const { speech, logs } = createTestApp({ engine });
  const pending = speech(body);
  await tick();
  engine.release(0);
  const res = await pending;
  expect(res.status).toBe(200);
  await tick();
  engine.calls[1]?.reject(new Error("worker crashed"));
  await expect(res.arrayBuffer()).rejects.toThrow();
  const failed = lines(logs).filter((l) => l.msg === "response stream failed");
  expect(failed).toHaveLength(1);
  expect(failed[0]).toMatchObject({ level: "error", chunks: 1, bytes: expect.any(Number), error: "Error: worker crashed", requestId: expect.any(String) });
  expect(logs.join("\n")).not.toContain("Selamat pagi");
});

test("a client cancel reports how many bytes it had received and is not logged as an error", async () => {
  const engine = new FakeEngine(true);
  const { speech, logs } = createTestApp({ engine });
  const pending = speech(body);
  await tick();
  engine.release(0);
  const res = await pending;
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  await reader.read();
  await reader.cancel();
  await tick();
  const all = lines(logs);
  expect(all.filter((l) => l.level === "error")).toHaveLength(0);
  expect(all.filter((l) => l.msg === "request cancelled")[0]).toMatchObject({ chunks: 1, bytes: expect.any(Number), status: 499 });
});
