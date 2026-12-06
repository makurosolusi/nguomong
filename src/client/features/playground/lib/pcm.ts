/** Sample rate of OpenAI-style PCM (and of the SSE audio deltas). */
export const PCM_RATE = 24000;
const WAV_HEADER_BYTES = 44;

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Turns arbitrarily split s16le bytes into floats, carrying a dangling odd byte to the next push. */
export class S16Decoder {
  private carry: number | null = null;

  push(bytes: Uint8Array): Float32Array<ArrayBuffer> {
    let data = bytes;
    if (this.carry !== null) {
      const joined = new Uint8Array(bytes.length + 1);
      joined[0] = this.carry;
      joined.set(bytes, 1);
      data = joined;
      this.carry = null;
    }
    const even = data.length - (data.length % 2);
    if (even !== data.length) this.carry = data[data.length - 1] ?? null;
    const view = new DataView(data.buffer, data.byteOffset, even);
    const out = new Float32Array(even / 2);
    for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
    return out;
  }
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Builds a mono 16-bit WAV file from raw s16le bytes. */
export function buildWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const out = new Uint8Array(WAV_HEADER_BYTES + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  tag(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, pcm.length, true);
  out.set(pcm, WAV_HEADER_BYTES);
  return out;
}

/** Reads rate and payload from a WAV; tolerates the 0xFFFFFFFF sizes of a streaming header. */
export function parseWav(bytes: Uint8Array): { sampleRate: number; pcm: Uint8Array } {
  if (bytes.length < WAV_HEADER_BYTES || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF") {
    throw new Error("Not a WAV file");
  }
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  return { sampleRate: v.getUint32(24, true), pcm: bytes.subarray(WAV_HEADER_BYTES) };
}
