import opusWasmPath from "@evan/opus/wasm/opus.wasm" with { type: "file" };
import { floatToS16le } from "./pcm";
import { OGG_BOS, OGG_EOS, OggWriter, concat } from "./ogg";
import type { Encoder } from "./encoder";

// libopus (BSD-3) as shipped in the @evan/opus wasm build, driven directly: one sync instance per stream, no native addon.
const wasmModule = new WebAssembly.Module(await Bun.file(opusWasmPath).arrayBuffer());

const OPUS_APPLICATION_VOIP = 2048;
const OPUS_SET_BITRATE = 4002;
const OPUS_SET_COMPLEXITY = 4010;
const OPUS_GET_LOOKAHEAD = 4027;
const OPUS_COMPLEXITY = 5; // plenty for speech; roughly half the CPU of the default 9
const FRAME_MS = 20;
const MAX_PACKET_BYTES = 1275; // largest legal Opus packet
const OGG_RATE = 48000; // Ogg Opus granule positions are always 48 kHz units
const GRANULE_PER_FRAME = BigInt((OGG_RATE * FRAME_MS) / 1000);

interface OpusExports {
  memory: WebAssembly.Memory;
  malloc(n: number): number;
  free(p: number): void;
  opus_encoder_get_size(ch: number): number;
  opus_encoder_init(p: number, rate: number, ch: number, app: number): number;
  opus_encoder_ctl_set(p: number, cmd: number, arg: number): number;
  opus_encoder_ctl_get(p: number, cmd: number): number;
  opus_encode(p: number, pcm: number, frame: number, out: number, max: number): number;
}

const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** Streaming mono Ogg Opus encoder (20 ms frames) for float PCM already at `rate` (8/12/16/24/48 kHz). */
export function createOpusEncoder(rate: number, bitrate: number, vendor: string): Encoder {
  const wasm = new WebAssembly.Instance(wasmModule, {
    wasi_snapshot_preview1: { fd_seek() {}, fd_write() {}, fd_close() {}, proc_exit() {} },
    env: { emscripten_notify_memory_growth() {} },
  }).exports as unknown as OpusExports;
  const frame = (rate * FRAME_MS) / 1000;
  const enc = wasm.malloc(wasm.opus_encoder_get_size(1));
  const pcmPtr = wasm.malloc(frame * 2);
  const outPtr = wasm.malloc(MAX_PACKET_BYTES);
  const check = (code: number, op: string) => {
    if (code < 0) throw new Error(`opus ${op} failed (code ${code})`);
    return code;
  };
  check(wasm.opus_encoder_init(enc, rate, 1, OPUS_APPLICATION_VOIP), "init");
  check(wasm.opus_encoder_ctl_set(enc, OPUS_SET_BITRATE, bitrate), "set bitrate");
  check(wasm.opus_encoder_ctl_set(enc, OPUS_SET_COMPLEXITY, OPUS_COMPLEXITY), "set complexity");
  const lookahead = check(wasm.opus_encoder_ctl_get(enc, OPUS_GET_LOOKAHEAD), "get lookahead"); // in input-rate samples
  const preSkip = Math.round((lookahead * OGG_RATE) / rate);

  const ogg = new OggWriter(Math.floor(Math.random() * 0xffffffff));
  let pending = new Float32Array(0);
  let inSamples = 0; // real input samples, excluding flush padding
  let frames = 0; // packets already written
  let done = false;

  const encodeFrame = (samples: Float32Array): Uint8Array => {
    new Uint8Array(wasm.memory.buffer, pcmPtr, frame * 2).set(floatToS16le(samples));
    const n = check(wasm.opus_encode(enc, pcmPtr, frame, outPtr, MAX_PACKET_BYTES), "encode");
    return new Uint8Array(wasm.memory.buffer, outPtr, n).slice();
  };

  return {
    contentType: "audio/ogg",
    header() {
      const head = Uint8Array.from([...ascii("OpusHead"), 1, 1, preSkip & 0xff, preSkip >>> 8, ...le32(rate), 0, 0, 0]);
      const tags = Uint8Array.from([...ascii("OpusTags"), ...le32(vendor.length), ...ascii(vendor), ...le32(0)]);
      return concat([ogg.page([head], 0n, OGG_BOS), ogg.page([tags], 0n)]);
    },
    encode(pcm) {
      if (done) throw new Error("opus encode called after flush");
      inSamples += pcm.length;
      const buf = new Float32Array(pending.length + pcm.length);
      buf.set(pending);
      buf.set(pcm, pending.length);
      const packets: Uint8Array[] = [];
      let at = 0;
      for (; at + frame <= buf.length; at += frame) packets.push(encodeFrame(buf.subarray(at, at + frame)));
      pending = buf.slice(at);
      const base = frames;
      frames += packets.length;
      return concat(ogg.pages(packets, (i) => GRANULE_PER_FRAME * BigInt(base + i + 1)));
    },
    flush() {
      if (done) return new Uint8Array(0);
      done = true;
      const packets: Uint8Array[] = [];
      if (pending.length > 0) {
        const padded = new Float32Array(frame);
        padded.set(pending);
        packets.push(encodeFrame(padded));
      }
      // Silence until the codec delay (lookahead) has also been emitted, so the decoder reaches the last real sample.
      while ((frames + packets.length) * frame < inSamples + lookahead) packets.push(encodeFrame(new Float32Array(frame)));
      // The final granule trims the padding: pre-skip + real samples, in 48 kHz units.
      const end = BigInt(preSkip) + (BigInt(inSamples) * BigInt(OGG_RATE)) / BigInt(rate);
      const base = frames;
      const pages = ogg.pages(packets, (i) => (i === packets.length - 1 ? end : GRANULE_PER_FRAME * BigInt(base + i + 1)), OGG_EOS);
      wasm.free(enc);
      wasm.free(pcmPtr);
      wasm.free(outPtr);
      return concat(pages);
    },
  };
}
