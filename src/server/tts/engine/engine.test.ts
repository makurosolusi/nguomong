import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import { EngineTimeoutError, QueueFullError, TtsEngine, type SynthRequest } from "./index";

const MODEL_DIR = process.env.TTS_MODEL_DIR ?? `${process.env.HOME}/.wibu/tts/model`;
const hasModel = fs.existsSync(`${MODEL_DIR}/onnx/tts.json`);
if (!hasModel) console.warn(`SKIPPING engine tests: model not found at ${MODEL_DIR} (set TTS_MODEL_DIR)`);
const suite = hasModel ? describe : describe.skip;

// test-only: Indonesian sentence from spike/onnx-bun/texts.ts
const TEXT = "Selamat pagi semuanya, hari ini kita akan membahas cara kerja sistem suara buatan yang berjalan di komputer.";
// test-only: duration measured once with M1, 8 steps, via spike synth.ts
const REFERENCE_SECONDS = 8.22;
const base: SynthRequest = { text: TEXT, voice: "M1", lang: "id", steps: 8, speed: 1, seed: 1 };
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

suite("TtsEngine", () => {
  let engine: TtsEngine;
  beforeAll(async () => {
    engine = await TtsEngine.create({ modelDir: MODEL_DIR, workers: 1, threads: 2, queueMax: 1, timeoutMs: 60_000 });
  }, 120_000);
  afterAll(async () => {
    await engine.close();
  });

  test("synth returns Float32Array near the reference duration", async () => {
    const t = performance.now();
    const pcm = await engine.synth(base);
    const secs = pcm.length / engine.sampleRate;
    console.log(`duration=${secs.toFixed(2)}s rtf=${((performance.now() - t) / 1000 / secs).toFixed(2)}`);
    expect(pcm).toBeInstanceOf(Float32Array);
    expect(engine.sampleRate).toBe(44100);
    expect(secs).toBeGreaterThan(1);
    expect(Math.abs(secs - REFERENCE_SECONDS) / REFERENCE_SECONDS).toBeLessThan(0.05);
    expect(rms(pcm)).toBeGreaterThan(0.01);
  }, 60_000);

  test("same seed is identical, different seed differs", async () => {
    const req = { ...base, text: "Halo dunia.", steps: 4 };
    const [a, b, c] = [await engine.synth(req), await engine.synth(req), await engine.synth({ ...req, seed: 2 })];
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
    expect(Buffer.from(a.buffer).equals(Buffer.from(c.buffer))).toBe(false);
  }, 60_000);

  test("invalid fields throw RangeError naming the field", async () => {
    await expect(engine.synth({ ...base, voice: "X9" as never })).rejects.toThrow(/voice/);
    await expect(engine.synth({ ...base, voice: "X9" as never })).rejects.toBeInstanceOf(RangeError);
    await expect(engine.synth({ ...base, lang: "xx" })).rejects.toThrow(/lang/);
    await expect(engine.synth({ ...base, steps: 17 })).rejects.toThrow(/steps/);
    await expect(engine.synth({ ...base, speed: 0.4 })).rejects.toThrow(/speed/);
  });

  test("queue full rejects, abort while queued removes the job", async () => {
    const ac = new AbortController();
    const short = { ...base, text: "Halo.", steps: 2 };
    const running = engine.synth(short);
    const queued = engine.synth(short, ac.signal);
    await expect(engine.synth(short)).rejects.toBeInstanceOf(QueueFullError);
    expect(engine.stats().queued).toBe(1);
    ac.abort();
    await expect(queued).rejects.toMatchObject({ name: "AbortError" });
    expect(engine.stats().queued).toBe(0);
    expect((await running).length).toBeGreaterThan(0);
  }, 60_000);

  test("abort while running discards the result and frees the slot", async () => {
    const ac = new AbortController();
    const p = engine.synth({ ...base, steps: 4 }, ac.signal);
    await Bun.sleep(20);
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    expect((await engine.synth({ ...base, text: "Halo.", steps: 2 })).length).toBeGreaterThan(0);
  }, 60_000);

  test("abort mid-flight frees the slot within about one model run", async () => {
    const long = { ...base, text: TEXT.repeat(2), steps: 16 };
    const timeIt = async (steps: number) => {
      const t = performance.now();
      await engine.synth({ ...long, steps });
      return performance.now() - t;
    };
    await timeIt(2); // settle caches
    const stepMs = ((await timeIt(10)) - (await timeIt(2))) / 8;
    const ac = new AbortController();
    const p = engine.synth(long, ac.signal);
    p.catch(() => undefined);
    await Bun.sleep(200);
    const abortedAt = performance.now();
    ac.abort();
    let startedAt = 0;
    await engine.synth({ ...base, text: "Halo.", steps: 1 }, undefined, () => (startedAt = performance.now()));
    const waitMs = startedAt - abortedAt;
    console.log(`stepMs=${stepMs.toFixed(0)} next-start wait=${waitMs.toFixed(0)}ms`);
    // The in-flight model run (one step, or a text-encoder/vocoder run) must finish first; 2x step absorbs CPU contention.
    // Without cancellation this wait was ~10 s, so the bound still catches a regression.
    expect(waitMs).toBeLessThan(stepMs * 2 + 300);
  }, 120_000);

  test("event loop stays responsive during synth", async () => {
    let last = performance.now();
    let maxGap = 0;
    const iv = setInterval(() => {
      const now = performance.now();
      maxGap = Math.max(maxGap, now - last);
      last = now;
    }, 10);
    await engine.synth(base);
    clearInterval(iv);
    console.log(`max event-loop gap=${maxGap.toFixed(1)}ms`);
    expect(maxGap).toBeLessThan(50);
  }, 60_000);
});

suite("TtsEngine timeout", () => {
  test("request exceeding timeoutMs rejects with EngineTimeoutError", async () => {
    const e = await TtsEngine.create({ modelDir: MODEL_DIR, workers: 1, threads: 2, queueMax: 1, timeoutMs: 50 });
    await expect(e.synth(base)).rejects.toBeInstanceOf(EngineTimeoutError);
    await e.close();
  }, 120_000);
});
