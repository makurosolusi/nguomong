/** Converts float samples (-1..1) to 16-bit little-endian PCM bytes, clamping out-of-range values. */
export function floatToS16le(pcm: Float32Array): Uint8Array {
  const out = new Uint8Array(pcm.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i] ?? 0));
    view.setInt16(i * 2, Math.round(s * 32767), true);
  }
  return out;
}

const WAV_HEADER_BYTES = 44;
const WAV_STREAM_SIZE = 0xffffffff;

/** Builds a 44-byte mono 16-bit PCM WAV header; "stream" writes 0xFFFFFFFF sizes for unknown length. */
export function wavHeader(sampleRate: number, channels: 1, dataBytes: number | "stream"): Uint8Array {
  const out = new Uint8Array(WAV_HEADER_BYTES);
  const v = new DataView(out.buffer);
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  const stream = dataBytes === "stream";
  ascii(0, "RIFF");
  v.setUint32(4, stream ? WAV_STREAM_SIZE : 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, stream ? WAV_STREAM_SIZE : dataBytes, true);
  return out;
}

/** Returns `ms` of zero samples at `sampleRate`. */
export function silence(ms: number, sampleRate: number): Float32Array {
  return new Float32Array(Math.round((ms * sampleRate) / 1000));
}
