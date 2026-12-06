import mp3WasmPath from "wasm-media-encoders/wasm/mp3" with { type: "file" };
import type { Encoder } from "./encoder";

// LAME (LGPL-2.1+) lives only in this separate .wasm file, embedded as an asset, never merged into our JS.
// It is replaceable: rebuild from the public repo with another mp3.wasm (see PLAN/decisions.md D15).
const wasmModule = new WebAssembly.Module(await Bun.file(mp3WasmPath).arrayBuffer());

const NO_VBR_QUALITY = -1; // constant bitrate

interface Mp3Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(n: number): number;
  free(p: number): void;
  enc_init(params: number): number;
  enc_get_pcm(ref: number, n: number): number;
  enc_get_out_buf(ref: number): number;
  enc_encode(ref: number, n: number): number;
  enc_flush(ref: number): number;
  enc_free(ref: number): void;
}

/** Streaming mono MP3 (CBR) encoder for float PCM already at `rate`; `kbps` must be a standard MPEG bitrate for that rate. */
export function createMp3Encoder(rate: number, kbps: number): Encoder {
  const wasm = new WebAssembly.Instance(wasmModule, {
    wasi_snapshot_preview1: {
      proc_exit(code: number) {
        throw new Error(`mp3 encoder exited (${code})`);
      },
    },
    env: { emscripten_notify_memory_growth() {} },
  }).exports as unknown as Mp3Exports;
  wasm._initialize();

  // Params layout from wasm-media-encoders 0.7.0: u32 channels, u32 rate, i32 bitrate, f32 vbrQuality, i32 outputRate (0 = same).
  const params = wasm.malloc(20);
  const pv = new DataView(wasm.memory.buffer, params, 20);
  pv.setUint32(0, 1, true);
  pv.setUint32(4, rate, true);
  pv.setInt32(8, kbps, true);
  pv.setFloat32(12, NO_VBR_QUALITY, true);
  pv.setInt32(16, 0, true);
  const ref = wasm.enc_init(params);
  wasm.free(params);
  if (!ref) throw new Error(`mp3 encoder init failed (rate ${rate}, ${kbps} kbps)`);

  const out = (n: number, op: string) => {
    if (n < 0) throw new Error(`mp3 ${op} failed (code ${n})`);
    return new Uint8Array(wasm.memory.buffer, wasm.enc_get_out_buf(ref), n).slice();
  };

  return {
    contentType: "audio/mpeg",
    header: () => new Uint8Array(0),
    encode(pcm) {
      if (pcm.length === 0) return new Uint8Array(0);
      const channels = wasm.enc_get_pcm(ref, pcm.length);
      if (!channels) throw new Error("mp3 pcm buffer allocation failed");
      const ptr = new Int32Array(wasm.memory.buffer, channels, 1)[0] as number;
      new Float32Array(wasm.memory.buffer, ptr, pcm.length).set(pcm);
      return out(wasm.enc_encode(ref, pcm.length), "encode");
    },
    flush() {
      const tail = out(wasm.enc_flush(ref), "flush");
      wasm.enc_free(ref);
      return tail;
    },
  };
}
