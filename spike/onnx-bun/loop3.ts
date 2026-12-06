// SPIKE: do not merge — event loop on main thread while a Worker runs inference
const w = new Worker(new URL("./worker.ts", import.meta.url));
const msg = () => new Promise<any>((r) => (w.onmessage = (e) => r(e.data)));
await msg();
const text = "Selamat pagi semuanya, hari ini kita akan membahas cara kerja sistem suara buatan yang berjalan di komputer.";
w.postMessage({ text, steps: 8 }); await msg(); // warm
const t0 = performance.now(); let last = t0, maxGap = 0, ticks = 0;
const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; ticks++; }, 10);
w.postMessage({ text, steps: 8 }); const r = await msg();
clearInterval(iv);
console.log({ synthMs: r.ms, ticks, expected: Math.round(r.ms / 10), maxGapMs: Math.round(maxGap) });
w.terminate();
