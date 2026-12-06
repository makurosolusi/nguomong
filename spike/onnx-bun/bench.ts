// SPIKE: do not merge
// usage: bun bench.ts [threads] [steps] [--write] [--loop]
import fs from "fs";
import { SENTENCE, PARAGRAPH } from "./texts";
import { loadTts, loadVoice, synthChunk, chunkText, wavBuffer } from "./synth";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const threads = Number(args[0] ?? 0) || undefined;
const steps = Number(args[1] ?? 8);
const write = process.argv.includes("--write");
const loop = process.argv.includes("--loop");
const rss = () => Math.round(process.memoryUsage.rss() / 1048576);
const ms = (t0: number) => +(performance.now() - t0).toFixed(0);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

let t0 = performance.now();
const tts = await loadTts(threads);
const loadMs = ms(t0);
const style = loadVoice("M1");
t0 = performance.now();
await synthChunk(tts, SENTENCE, "id", style, steps);
const warmMs = ms(t0);

async function run(label: string, text: string) {
  const sents = chunkText(text, 1); // maxLen 1 => one sentence per chunk
  const t = performance.now();
  let first = 0; const parts: Float32Array[] = [];
  for (const s of sents) {
    parts.push(await synthChunk(tts, s, "id", style, steps));
    if (!first) first = ms(t);
  }
  const total = ms(t);
  const n = parts.reduce((a, p) => a + p.length, 0);
  const pcm = new Float32Array(n); let o = 0; for (const p of parts) { pcm.set(p, o); o += p.length; }
  const audio = n / tts.sampleRate;
  console.log(JSON.stringify({ label, threads: threads ?? "default", steps, loadMs, warmMs, sentences: sents.length, firstMs: first, totalMs: total, audioSec: +audio.toFixed(2), rtf: +(total / 1000 / audio).toFixed(3), rms: +rms(pcm).toFixed(4), peak: pcm.reduce((a, v) => Math.max(a, Math.abs(v)), 0).toFixed(2), rssMB: rss() }));
  return pcm;
}
await run("sentence", SENTENCE);
const pcm = await run("paragraph", PARAGRAPH);
if (write) fs.writeFileSync("out/bun_M1.wav", wavBuffer(pcm, tts.sampleRate));

if (loop) { // event-loop jitter while session.run executes
  let last = performance.now(), maxGap = 0, ticks = 0;
  const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; ticks++; }, 10);
  const t = performance.now();
  await synthChunk(tts, SENTENCE, "id", style, steps);
  clearInterval(iv);
  console.log(JSON.stringify({ eventLoop: { tickMs: 10, ticks, expectedTicks: Math.round((performance.now() - t) / 10), maxGapMs: +maxGap.toFixed(1), synthMs: ms(t) } }));
}
