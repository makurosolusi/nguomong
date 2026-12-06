import { describe, expect, test } from "bun:test";
import { FakeEngine, FAKE_RATE } from "../../app.fixtures";
import { prepare } from "../text";
import { speak, speakSse, type SpeakRequest, type SpeechEngine, type StreamEnd } from "./index";

const TEXT = `Selamat pagi semuanya. ${"Hari ini cuaca sangat cerah sekali dan kita akan belajar bersama. ".repeat(14)}`;
const req = (over: Partial<SpeakRequest> = {}): SpeakRequest => ({
  input: TEXT, voice: "F1", lang: "id", steps: 8, speed: 1, normalize: "full", format: "wav", ...over,
});
const NCHUNKS = prepare(TEXT, "id", "full").length;
const tick = () => new Promise((r) => setTimeout(r, 5));

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

test("fixture text splits into several chunks", () => {
  expect(NCHUNKS).toBeGreaterThanOrEqual(3);
});

describe("speak (raw audio)", () => {
  test("wav: streaming header first, then 16-bit samples for every chunk", async () => {
    const engine = new FakeEngine();
    const r = await speak(engine, req());
    expect(r.contentType).toBe("audio/wav");
    expect(r.sampleRate).toBe(FAKE_RATE);
    const bytes = await readAll(r.stream);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(0xffffffff);
    expect(new DataView(bytes.buffer).getUint32(24, true)).toBe(FAKE_RATE);
    expect(engine.calls).toHaveLength(NCHUNKS);
    const seconds = (bytes.length - 44) / 2 / FAKE_RATE;
    expect(seconds).toBeGreaterThan(NCHUNKS * 0.1 - 0.05); // each fake chunk is 100 ms plus pauses
  });

  test("pcm: no header, 24 kHz", async () => {
    const r = await speak(new FakeEngine(), req({ format: "pcm" }));
    expect(r.sampleRate).toBe(24000);
    const bytes = await readAll(r.stream);
    expect(String.fromCharCode(...bytes.slice(0, 4))).not.toBe("RIFF");
    expect(bytes.length % 2).toBe(0);
  });

  test("first bytes arrive before the engine has finished the last chunk; look-ahead is exactly one chunk", async () => {
    const engine = new FakeEngine(true);
    const pending = speak(engine, req());
    await tick();
    expect(engine.calls).toHaveLength(1); // nothing is submitted ahead before chunk 0 is done
    engine.release(0);
    const r = await pending;
    await tick();
    expect(engine.calls).toHaveLength(2); // chunk 1 is requested as soon as chunk 0 is out, chunk 2 is not
    const reader = r.stream.getReader();
    const first = await reader.read(); // header + chunk 0 audio, while chunks 1..n are unfinished
    expect(first.done).toBe(false);
    expect(first.value?.length).toBeGreaterThanOrEqual(44);
    expect(engine.calls).toHaveLength(2);
    engine.release(1);
    await reader.read(); // chunk 0 audio (queued behind the header)
    await reader.read(); // chunk 1 audio
    await tick();
    expect(engine.calls).toHaveLength(3);
    let done = false;
    const drain = (async () => {
      while (!done) done = (await reader.read()).done;
    })();
    for (let released = 2; !done; await tick()) {
      for (; released < engine.calls.length; released++) engine.release(released);
    }
    await drain;
    expect(engine.calls).toHaveLength(NCHUNKS);
  });

  test("cancelling the stream aborts the outstanding synth and submits nothing more", async () => {
    const engine = new FakeEngine(true);
    const pending = speak(engine, req());
    await tick();
    engine.release(0);
    const r = await pending;
    await tick();
    expect(engine.calls).toHaveLength(2);
    await r.stream.cancel();
    expect(engine.aborted).toBe(1);
    expect(engine.calls[1]?.signal?.aborted).toBe(true);
    await tick();
    expect(engine.calls).toHaveLength(2);
  });

  test("an aborted request signal cancels synthesis before the first chunk is ready", async () => {
    const engine = new FakeEngine(true);
    const ctl = new AbortController();
    const pending = speak(engine, req(), ctl.signal);
    await tick();
    ctl.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(engine.aborted).toBe(1);
  });

  test("an engine failure mid-stream errors the stream (no silent truncation)", async () => {
    const engine = new FakeEngine(true);
    const pending = speak(engine, req());
    await tick();
    engine.release(0);
    const r = await pending;
    await tick();
    engine.calls[1]?.reject(new Error("boom"));
    await expect(readAll(r.stream)).rejects.toThrow("boom");
  });

  test("end hook: complete reports every body byte; a mid-stream failure reports the bytes sent before it", async () => {
    const ends: StreamEnd[] = [];
    const ok = await speak(new FakeEngine(), req(), undefined, undefined, (e) => ends.push(e));
    const body = await readAll(ok.stream);
    expect(ends).toEqual([{ outcome: "complete", chunks: NCHUNKS, bytes: body.length }]);

    const engine = new FakeEngine(true);
    const pending = speak(engine, req(), undefined, undefined, (e) => ends.push(e));
    await tick();
    engine.release(0);
    const r = await pending;
    await tick();
    engine.calls[1]?.reject(new Error("boom"));
    await expect(readAll(r.stream)).rejects.toThrow("boom");
    expect(ends).toHaveLength(2);
    expect(ends[1]).toMatchObject({ outcome: "error", chunks: 1, error: expect.objectContaining({ message: "boom" }) });
    expect(ends[1]?.bytes).toBeGreaterThan(44);
  });

  test("cancel hook gets the chunks synthesized and the bytes already handed out; end hook stays silent", async () => {
    const engine = new FakeEngine(true);
    const seen: [number, number][] = [];
    const ends: StreamEnd[] = [];
    const pending = speak(engine, req(), undefined, (chunks, bytes) => seen.push([chunks, bytes]), (e) => ends.push(e));
    await tick();
    engine.release(0);
    const r = await pending;
    await r.stream.cancel();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.[0]).toBe(1);
    expect(seen[0]?.[1]).toBeGreaterThan(44);
    expect(ends).toHaveLength(0);
  });

  test("queueMs is 0 when a worker was free", async () => {
    const r = await speak(new FakeEngine(), req());
    expect(r.queueMs).toBe(0);
    await r.stream.cancel();
  });
});

describe("exact queue time", () => {
  /** One worker, FIFO; every synth takes SYNTH_MS. Reports `onStart` when a job is handed to the worker. */
  const SYNTH_MS = 60;
  function oneWorkerEngine(): SpeechEngine {
    let tail: Promise<unknown> = Promise.resolve();
    return {
      sampleRate: FAKE_RATE,
      stats: () => ({ workers: 1, warm: 1, queued: 0, active: 0 }),
      synth(_req, _signal, onStart) {
        const run = tail.then(async () => {
          onStart?.();
          await new Promise((r) => setTimeout(r, SYNTH_MS));
          return new Float32Array(FAKE_RATE / 10);
        });
        tail = run;
        return run;
      },
    };
  }

  test("with workers=1 the second concurrent request queues for about the first one's synth time", async () => {
    const engine = oneWorkerEngine();
    const one = req({ input: "Halo dunia." });
    const [a, b] = await Promise.all([speak(engine, one), speak(engine, one)]);
    expect(a.queueMs).toBeLessThan(SYNTH_MS * 0.5);
    expect(b.queueMs).toBeGreaterThanOrEqual(SYNTH_MS * 0.8);
    await Promise.all([a.stream.cancel(), b.stream.cancel()]);
  });
});

describe("speakSse", () => {
  async function events(r: { stream: ReadableStream<Uint8Array> }) {
    const text = new TextDecoder().decode(await readAll(r.stream));
    return text.split("\n\n").filter(Boolean).map((block) => {
      expect(block.startsWith("data: ")).toBe(true);
      return JSON.parse(block.slice(6)) as Record<string, unknown> & { type: string };
    });
  }

  test("emits chunk -> delta pairs in order, then done with usage", async () => {
    const r = await speakSse(new FakeEngine(), req());
    expect(r.contentType).toBe("text/event-stream");
    const ev = await events(r);
    const types = ev.map((e) => e.type);
    expect(types[0]).toBe("nguomong.chunk");
    expect(types.at(-1)).toBe("speech.audio.done");
    const chunkEvents = ev.filter((e) => e.type === "nguomong.chunk");
    expect(chunkEvents.map((e) => e.index)).toEqual(Array.from({ length: NCHUNKS }, (_, i) => i));
    // every chunk event is followed (before the next chunk event) by at least one delta
    for (let i = 0; i < ev.length - 1; i++) {
      if (ev[i]?.type === "nguomong.chunk" && i > 0) expect(ev[i - 1]?.type).toBe("speech.audio.delta");
    }
    expect(chunkEvents[0]).toMatchObject({ start_ms: 0, text: expect.any(String), duration_ms: 100 });
    expect(Number(chunkEvents[1]?.start_ms)).toBeGreaterThan(100);
    expect(ev.at(-1)).toEqual({ type: "speech.audio.done", usage: { input_tokens: TEXT.length, output_tokens: 0, total_tokens: TEXT.length } });
  });

  test("deltas are base64 audio; concatenated they form a WAV (header in the first delta)", async () => {
    const ev = await events(await speakSse(new FakeEngine(), req()));
    const audio = Buffer.concat(ev.filter((e) => e.type === "speech.audio.delta").map((e) => Buffer.from(String(e.audio), "base64")));
    expect(audio.subarray(0, 4).toString()).toBe("RIFF");
    expect(audio.length).toBeGreaterThan(44 + NCHUNKS * 4000);
  });

  test("pcm deltas carry no header", async () => {
    const ev = await events(await speakSse(new FakeEngine(), req({ format: "pcm" })));
    const first = ev.find((e) => e.type === "speech.audio.delta");
    expect(Buffer.from(String(first?.audio), "base64").subarray(0, 4).toString()).not.toBe("RIFF");
  });
});
