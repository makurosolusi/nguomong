import { describe, expect, test } from "bun:test";
import { createTestApp, FakeEngine, VALID } from "../../app.fixtures";
import { TtsEngine, EngineUnavailableError, type SynthRequest } from "./index";

const REQ: SynthRequest = { text: "Halo.", voice: "M1", lang: "id", steps: 2, speed: 1, seed: 1 };

/** Minimal Worker stand-in: answers `init` with ready (or initError) and `synth` with a tiny buffer. */
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false;
  constructor(private readonly healthy: () => boolean) {}
  addEventListener(): void {}
  terminate(): void {
    this.terminated = true;
  }
  postMessage(msg: { type: string; id?: number }): void {
    if (msg.type === "init") queueMicrotask(() => this.reply(this.healthy() ? { type: "ready", sampleRate: 44100 } : { type: "initError", message: "model gone" }));
    if (msg.type === "synth") queueMicrotask(() => this.reply({ type: "done", id: msg.id, pcm: new Float32Array(10) }));
  }
  crash(): void {
    this.onerror?.({ message: "boom" });
  }
  private reply(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}

function harness(backoff: number[]) {
  let healthy = true;
  const workers: FakeWorker[] = [];
  const logs: string[] = [];
  const makeWorker = () => {
    const w = new FakeWorker(() => healthy);
    workers.push(w);
    return w as unknown as Worker;
  };
  const create = () => TtsEngine.create({
    modelDir: "unused", workers: 1, threads: 1, queueMax: 4, timeoutMs: 5000, respawnBackoffMs: backoff, makeWorker,
    log: (_l, msg) => logs.push(msg),
  });
  return { create, workers, logs, setHealthy: (v: boolean) => (healthy = v) };
}

const until = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) await Bun.sleep(5);
  expect(cond()).toBe(true);
};

describe("TtsEngine worker respawn", () => {
  test("a crashed worker is respawned after backoff and serves again", async () => {
    const h = harness([5]);
    const engine = await h.create();
    h.workers[0]?.crash();
    expect(engine.stats().warm).toBe(0);
    await until(() => engine.stats().warm === 1);
    expect((await engine.synth(REQ)).length).toBe(10);
    expect(h.logs).toContain("engine worker respawned");
    await engine.close();
  });

  test("respawn keeps retrying within the bound; when all attempts fail it stops and synth fails fast", async () => {
    const h = harness([5, 5]);
    const engine = await h.create();
    h.setHealthy(false);
    h.workers[0]?.crash();
    await until(() => h.logs.includes("engine has no running worker and gave up respawning"));
    expect(h.workers).toHaveLength(3); // original + 2 bounded attempts
    expect(engine.stats().warm).toBe(0);
    await expect(engine.synth(REQ)).rejects.toBeInstanceOf(EngineUnavailableError);
    await engine.close();
  });

  test("jobs queued while the last worker is down fail with EngineUnavailableError once respawn gives up", async () => {
    const h = harness([20]);
    const engine = await h.create();
    h.setHealthy(false);
    h.workers[0]?.crash();
    const queued = engine.synth(REQ); // slot is respawning, so the job waits in the queue
    await expect(queued).rejects.toBeInstanceOf(EngineUnavailableError);
    await engine.close();
  });
});

describe("readiness with no warm worker", () => {
  test("/api/ready answers 503 with engine.state=error and /v1 answers 503 model_not_ready", async () => {
    const engine = new FakeEngine();
    engine.statsOverride = { workers: 1, warm: 0, queued: 0, active: 0 };
    const { call, speech } = createTestApp({ engine });
    const ready = await call("/api/ready");
    expect(ready.status).toBe(503);
    const body = (await ready.json()) as { ready: boolean; engine: { state: string; error: string } };
    expect(body.ready).toBe(false);
    expect(body.engine.state).toBe("error");
    expect(body.engine.error).toMatch(/^engine_unavailable: /);
    const res = await speech(VALID);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("model_not_ready");
    expect(engine.calls).toHaveLength(0);
  });

  test("an engine error reaching the route maps to 503 model_not_ready, not a 500", async () => {
    const engine = new FakeEngine();
    engine.failWith = new EngineUnavailableError("no synthesis worker is running");
    const res = await createTestApp({ engine }).speech(VALID);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("model_not_ready");
  });
});
