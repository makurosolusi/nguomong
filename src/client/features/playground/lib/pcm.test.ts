import { describe, expect, test } from "bun:test";
import { base64ToBytes, buildWav, concatBytes, parseWav, S16Decoder } from "./pcm";

describe("pcm", () => {
  test("decodes base64 into bytes", () => {
    expect([...base64ToBytes(btoa(String.fromCharCode(1, 2, 255)))]).toEqual([1, 2, 255]);
  });

  test("S16Decoder maps s16le to floats", () => {
    const bytes = new Uint8Array(new Int16Array([0, 16384, -32768, 32767]).buffer);
    const out = new S16Decoder().push(bytes);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(0.5);
    expect(out[2]).toBe(-1);
    expect(out[3]).toBeCloseTo(0.99997, 4);
  });

  test("S16Decoder carries an odd trailing byte into the next push", () => {
    const all = new Uint8Array(new Int16Array([1000, -2000, 3000]).buffer);
    const d = new S16Decoder();
    const a = d.push(all.subarray(0, 3));
    const b = d.push(all.subarray(3));
    expect(a.length + b.length).toBe(3);
    expect([...a, ...b].map((v) => Math.round(v * 32768))).toEqual([1000, -2000, 3000]);
  });

  test("buildWav writes a valid mono 16-bit header and parseWav reads it back", () => {
    const pcm = concatBytes([new Uint8Array([1, 0, 2, 0]), new Uint8Array([3, 0])]);
    const wav = buildWav(pcm, 24000);
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.subarray(8, 12))).toBe("WAVE");
    expect(v.getUint32(4, true)).toBe(36 + pcm.length);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint32(40, true)).toBe(pcm.length);
    const parsed = parseWav(wav);
    expect(parsed.sampleRate).toBe(24000);
    expect([...parsed.pcm]).toEqual([...pcm]);
  });

  test("parseWav rejects non-WAV input", () => {
    expect(() => parseWav(new Uint8Array(64))).toThrow("Not a WAV file");
  });
});
