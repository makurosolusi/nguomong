// SPIKE: do not merge — is session.run() itself blocking the event loop?
import * as ort from "onnxruntime-node";
import { loadTts, loadVoice, synthChunk } from "./synth";
const tts = await loadTts(Number(process.argv[2]) || undefined);
const style = loadVoice("M1");
await synthChunk(tts, "Selamat pagi semuanya.", "id", style, 2);
// wrap run() to time the synchronous call part vs the awaited part
for (const k of ["dp", "te", "ve", "voc"] as const) {
  const s: any = tts[k], orig = s.run.bind(s);
  s.run = async (...a: any[]) => { const t = performance.now(); const p = orig(...a); const sync = performance.now() - t; const r = await p; (globalThis as any).log.push([k, +sync.toFixed(1), +(performance.now() - t).toFixed(1)]); return r; };
}
(globalThis as any).log = [];
let last = performance.now(), maxGap = 0, ticks = 0;
const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; ticks++; }, 10);
const t = performance.now();
await synthChunk(tts, "Selamat pagi semuanya, hari ini kita akan membahas cara kerja sistem suara buatan yang berjalan di komputer.", "id", style, 8);
clearInterval(iv);
const total = performance.now() - t;
console.log({ total: +total.toFixed(0), ticks, expected: Math.round(total / 10), maxGap: +maxGap.toFixed(0) });
console.log((globalThis as any).log.map((l: any) => l.join(":")).join(" "));
