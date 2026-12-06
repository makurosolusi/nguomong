// SPIKE: do not merge — client for `tts-go serve` (protocol: tts-go docs §12)
// usage: bun ttsgo_client.ts <socket> [--write]
import fs from "fs";
import { chunkText, wavBuffer } from "./synth";
import { SENTENCE, PARAGRAPH } from "./texts";
const sock = process.argv[2];
const write = process.argv.includes("--write");

function frame(type: number, obj: object) {
  const p = Buffer.from(JSON.stringify(obj)); const b = Buffer.alloc(5 + p.length);
  b.writeUInt32BE(1 + p.length, 0); b[4] = type; p.copy(b, 5); return b;
}
let buf = Buffer.alloc(0); let onFrame: (t: number, p: Buffer) => void = () => {};
const s = await Bun.connect({ unix: sock, socket: {
  data(_s, d) { buf = Buffer.concat([buf, d]); while (buf.length >= 5) { const n = buf.readUInt32BE(0); if (buf.length < 4 + n) break; onFrame(buf[4], buf.subarray(5, 4 + n)); buf = buf.subarray(4 + n); } },
} });
let id = 0;
function synth(text: string) { // one sentence -> {firstMs, totalMs, pcm}
  return new Promise<{ firstMs: number; totalMs: number; pcm: Buffer }>((res, rej) => {
    const myId = ++id, t = performance.now(); let first = 0; const parts: Buffer[] = [];
    onFrame = (type, p) => {
      if (type === 3) { if (!first) first = performance.now() - t; parts.push(Buffer.from(p)); }
      else if (type === 4) res({ firstMs: first, totalMs: performance.now() - t, pcm: Buffer.concat(parts) });
      else if (type === 5) rej(new Error(p.toString()));
    };
    s.write(frame(1, { id: myId, text }));
  });
}
async function run(label: string, text: string) {
  const t = performance.now(); let first = 0; const pcms: Buffer[] = [];
  for (const sent of chunkText(text, 1)) { const r = await synth(sent); if (!first) first = r.firstMs; pcms.push(r.pcm); }
  const total = performance.now() - t; const pcm = Buffer.concat(pcms);
  const i16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1); const f = Float32Array.from(i16, (v) => v / 32768);
  const audio = f.length / 44100;
  console.log(JSON.stringify({ label, firstMs: Math.round(first), totalMs: Math.round(total), audioSec: +audio.toFixed(2), rtf: +(total / 1000 / audio).toFixed(3), rms: +Math.sqrt(f.reduce((a, v) => a + v * v, 0) / f.length).toFixed(4) }));
  return f;
}
await synth("Halo."); // warm
await run("sentence", SENTENCE);
const f = await run("paragraph", PARAGRAPH);
if (write) fs.writeFileSync("out/ttsgo_M1_serve.wav", wavBuffer(f, 44100));
s.end();
