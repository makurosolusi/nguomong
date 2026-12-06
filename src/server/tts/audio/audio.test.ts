import { describe, expect, test } from "bun:test";
import { ChunkJoiner, Resampler, createEncoder, floatToS16le, resample, silence, wavHeader } from "./index";

function sine(freq: number, rate: number, n: number, amp = 0.5, phase = 0): Float32Array {
  return Float32Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * freq * (i / rate) + phase));
}
function rms(x: Float32Array, from: number, to: number): number {
  let s = 0;
  for (let i = from; i < to; i++) s += (x[i] as number) ** 2;
  return Math.sqrt(s / (to - from));
}
function cat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function maxJump(x: Float32Array): number {
  let m = 0;
  for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs((x[i] as number) - (x[i - 1] as number)));
  return m;
}

describe("floatToS16le", () => {
  test("edge values, clamp and little-endian", () => {
    const b = floatToS16le(Float32Array.of(0, 1, -1, 2, -3, 0.5));
    const v = new DataView(b.buffer);
    expect([0, 1, 2, 3, 4, 5].map((i) => v.getInt16(i * 2, true))).toEqual([0, 32767, -32767, 32767, -32767, 16384]);
    expect(Array.from(b.slice(2, 4))).toEqual([0xff, 0x7f]);
  });
});

describe("wavHeader", () => {
  test("sized header bytes", () => {
    const h = wavHeader(44100, 1, 1000);
    expect(h.length).toBe(44);
    expect(String.fromCharCode(...h.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...h.slice(8, 16))).toBe("WAVEfmt ");
    expect(String.fromCharCode(...h.slice(36, 40))).toBe("data");
    const v = new DataView(h.buffer);
    expect(v.getUint32(4, true)).toBe(1036);
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(44100);
    expect(v.getUint32(28, true)).toBe(88200);
    expect(v.getUint16(32, true)).toBe(2);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(1000);
  });
  test("stream header uses 0xFFFFFFFF sizes", () => {
    const v = new DataView(wavHeader(44100, 1, "stream").buffer);
    expect(v.getUint32(4, true)).toBe(0xffffffff);
    expect(v.getUint32(40, true)).toBe(0xffffffff);
  });
});

describe("resample", () => {
  test("length is about n * 24000 / 44100", () => {
    const out = resample(sine(1000, 44100, 44100), 44100, 24000);
    expect(Math.abs(out.length - 24000)).toBeLessThanOrEqual(2);
  });
  test("1 kHz keeps its frequency", () => {
    const out = resample(sine(1000, 44100, 44100), 44100, 24000);
    let crossings = 0;
    for (let i = 1; i < out.length; i++) if ((out[i - 1] as number) < 0 && (out[i] as number) >= 0) crossings++;
    expect(Math.abs(crossings - 1000)).toBeLessThanOrEqual(2);
    expect(rms(out, 1000, 23000)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
  test("15 kHz is attenuated by more than 30 dB", () => {
    const out = resample(sine(15000, 44100, 44100), 44100, 24000);
    const db = 20 * Math.log10(rms(out, 1000, 23000) / (0.5 / Math.SQRT2));
    expect(db).toBeLessThan(-30);
  });
  test("random chunk sizes equal one-shot", () => {
    const x = cat([sine(700, 44100, 20000), sine(3100, 44100, 20000, 0.3)]);
    const whole = resample(x, 44100, 24000);
    const r = new Resampler(44100, 24000);
    const parts: Float32Array[] = [];
    let pos = 0;
    let seed = 7;
    while (pos < x.length) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const n = 1 + (seed % 3000);
      parts.push(r.process(x.slice(pos, pos + n)));
      pos += n;
    }
    parts.push(r.flush());
    const inc = cat(parts);
    expect(inc.length).toBe(whole.length);
    for (let i = 0; i < whole.length; i++) expect(Math.abs((inc[i] as number) - (whole[i] as number))).toBeLessThan(1e-4);
  });
});

describe("ChunkJoiner", () => {
  const rate = 24000;
  const cf = 240; // 10 ms
  test("length = sum - crossfades + pauses", () => {
    const j = new ChunkJoiner({ sampleRate: rate });
    const a = sine(300, rate, 4800);
    const b = sine(500, rate, 3000);
    const c = sine(200, rate, 2400);
    const out = cat([j.push(a, 0), j.push(b, 100), j.push(c, 0), j.end()]);
    expect(out.length).toBe(4800 + 3000 + 2400 - cf + silence(100, rate).length);
  });
  test("no jump at joins despite phase discontinuity", () => {
    const j = new ChunkJoiner({ sampleRate: rate });
    const out = cat([
      j.push(sine(300, rate, 4800), 0),
      j.push(sine(300, rate, 4800, 0.5, 2.1), 0),
      j.push(sine(300, rate, 4800, 0.5, 4.2), 0),
      j.end(),
    ]);
    expect(maxJump(out)).toBeLessThan(0.1);
  });
  test("pause fades out, is silent, then fades in without jump", () => {
    const j = new ChunkJoiner({ sampleRate: rate });
    const out = cat([j.push(sine(300, rate, 4800), 200), j.push(sine(300, rate, 4800, 0.5, 2.1), 0), j.end()]);
    expect(out.length).toBe(9600 + silence(200, rate).length);
    expect(maxJump(out)).toBeLessThan(0.1);
    expect(out[4800 + 10]).toBe(0);
  });
  test("end() returns the held tail", () => {
    const j = new ChunkJoiner({ sampleRate: rate });
    expect(j.push(sine(300, rate, 4800), 0).length).toBe(4800 - cf);
    const tail = j.end();
    expect(tail.length).toBe(cf);
    expect(Math.abs(tail[cf - 1] as number)).toBeLessThan(0.01);
    expect(j.end().length).toBe(0);
  });
});

describe("createEncoder", () => {
  test("wav keeps rate with a stream header", () => {
    const e = createEncoder("wav", 44100);
    expect(e.contentType).toBe("audio/wav");
    expect(new DataView(e.header().buffer).getUint32(24, true)).toBe(44100);
    expect(e.encode(new Float32Array(10)).length).toBe(20);
  });
  test("pcm is headerless 24 kHz s16le across chunks", () => {
    const e = createEncoder("pcm", 44100);
    expect(e.contentType).toBe("audio/pcm");
    expect(e.header().length).toBe(0);
    const x = sine(1000, 44100, 44100);
    let bytes = 0;
    for (let p = 0; p < x.length; p += 4410) bytes += e.encode(x.slice(p, p + 4410)).length;
    expect(Math.abs(bytes / 2 - 24000)).toBeLessThan(40);
  });
  test("pcm flush drains the resampler tail: total within 2 samples of n*24000/44100", () => {
    const e = createEncoder("pcm", 44100);
    const x = sine(1000, 44100, 44100);
    let bytes = 0;
    for (let p = 0; p < x.length; p += 4410) bytes += e.encode(x.slice(p, p + 4410)).length;
    bytes += e.flush().length;
    expect(Math.abs(bytes / 2 - (x.length * 24000) / 44100)).toBeLessThanOrEqual(2);
  });
  test("wav flush is empty", () => {
    expect(createEncoder("wav", 44100).flush().length).toBe(0);
  });
});
