// P1-10 benchmark. Usage: bun bench/run.ts [matrix|conc|queue|wavs|all] ...
// Env: BENCH_RUNS (default 3), BENCH_PARA_RUNS (default 1), BENCH_WAV_DIR, BENCH_MODEL_DIR.
import { join } from "node:path";
import { f, median, paragraph, pct, prepareDataDir, row, sleep, speak, startServer, stopAll, TEXTS, withHealthProbe, type Sample } from "./harness";

const RUNS = Number(process.env.BENCH_RUNS ?? 3);
const PARA_RUNS = Number(process.env.BENCH_PARA_RUNS ?? 1);
const STEPS = [4, 6, 8];
const THREADS = [1, 2, 4];
const WAV_DIR = process.env.BENCH_WAV_DIR ?? "/private/tmp/claude-501/s/307682300316/scratchpad/p110";
const PARA = paragraph();

const head = (...c: string[]) => [row(...c), row(...c.map(() => "---"))].join("\n");
const ok = (s: Sample[]) => s.filter((x) => x.status === 200);
const med = (s: Sample[], k: keyof Sample) => median(ok(s).map((x) => x[k] as number));

async function matrix(dataDir: string) {
  console.log("\n## Single request (1 worker): median of runs; peak RSS = sampled max over the whole server run for that thread count\n");
  console.log(head("input", "steps", "threads", "runs", "queue ms", "TTFA s", "total s", "audio s", "RTF", "peak RSS MB"));
  const lag: number[] = [];
  let idle: number[] = [];
  for (const threads of THREADS) {
    const srv = await startServer(dataDir, { TTS_WORKERS: "1", TTS_THREADS: String(threads) });
    if (threads === 2) idle = (await withHealthProbe(srv.url, () => sleep(1000))).rtts;
    for (const [name, text, runs] of [["short", TEXTS.short, RUNS], ["2 sentences", TEXTS.two, RUNS], [`${PARA.length} chars`, PARA, PARA_RUNS]] as const) {
      if (name.endsWith("chars") && threads !== 2) continue; // paragraph only at the default thread count: ~90 s per run
      for (const steps of STEPS) {
        const samples: Sample[] = [];
        for (let i = 0; i < runs; i++) {
          const { result, rtts } = await withHealthProbe(srv.url, () => speak(srv.url, text, { steps }));
          samples.push(result);
          if (threads === 2) lag.push(...rtts);
        }
        console.log(row(name, steps, threads, runs, f(med(samples, "queueMs"), 0), f(med(samples, "ttfa") / 1000), f(med(samples, "total") / 1000), f(med(samples, "audioSec"), 1), f(med(samples, "rtf")), f(srv.peakRssMb(), 0)));
      }
    }
    await srv.stop();
  }
  console.log("\n## Event-loop lag proxy: /api/health round trip (ms) while synthesizing (threads=2, all steps, 2 sentences + paragraph)\n");
  console.log(head("state", "n", "p50", "p99", "max"));
  console.log(row("idle", idle.length, f(pct(idle, 50)), f(pct(idle, 99)), f(Math.max(...idle))));
  console.log(row("synthesizing", lag.length, f(pct(lag, 50)), f(pct(lag, 99)), f(Math.max(...lag))));
}

async function conc(dataDir: string) {
  console.log("\n## Concurrency: 4 parallel requests (2 sentences, steps 8, threads 2), 3 rounds\n");
  console.log(head("workers", "n", "TTFA p50 s", "TTFA p95 s", "total p50 s", "total p95 s", "round wall s", "peak RSS MB"));
  for (const workers of [1, 2]) {
    const srv = await startServer(dataDir, { TTS_WORKERS: String(workers), TTS_THREADS: "2" });
    const all: Sample[] = [];
    const walls: number[] = [];
    for (let r = 0; r < 3; r++) {
      const t = performance.now();
      all.push(...(await Promise.all([1, 2, 3, 4].map(() => speak(srv.url, TEXTS.two, { steps: 8 })))));
      walls.push(performance.now() - t);
    }
    const g = ok(all);
    const q = (k: "ttfa" | "total", p: number) => f(pct(g.map((x) => x[k]), p) / 1000);
    console.log(row(workers, `${g.length}/${all.length}`, q("ttfa", 50), q("ttfa", 95), q("total", 50), q("total", 95), f(median(walls) / 1000), f(srv.peakRssMb(), 0)));
    await srv.stop();
  }
}

async function queue(dataDir: string) {
  console.log("\n## Queue full: TTS_QUEUE_MAX=2, 1 worker, 6 parallel requests (~300 chars each)\n");
  const srv = await startServer(dataDir, { TTS_WORKERS: "1", TTS_QUEUE_MAX: "2" });
  const text = paragraph(300);
  const res = await Promise.all([1, 2, 3, 4, 5, 6].map(() => speak(srv.url, text, { steps: 8 })));
  console.log(head("#", "status", "code", "Retry-After", "total s"));
  res.forEach((r, i) => console.log(row(i + 1, r.status, r.code ?? "-", r.retryAfter ?? "-", f(r.total / 1000))));
  const n429 = res.filter((r) => r.status === 429);
  console.log(`\n200: ${res.filter((r) => r.status === 200).length}, 429: ${n429.length}, all 429 carry Retry-After: ${n429.every((r) => r.retryAfter)}`);
  await srv.stop();
}

async function wavs(dataDir: string) {
  const srv = await startServer(dataDir, { TTS_WORKERS: "1", TTS_THREADS: "2" });
  for (const steps of STEPS) {
    const path = join(WAV_DIR, `bench_id_2sent_steps${steps}.wav`);
    const s = await speak(srv.url, TEXTS.two, { steps, seed: 7, save: path });
    console.log(`wrote ${path} (${f(s.audioSec, 1)} s audio, TTFA ${f(s.ttfa / 1000)} s)`);
  }
  await srv.stop();
}

/** Event-loop lag: /api/health round trips during synthesis, next to the bench process's own timer drift (separates client/machine noise). */
async function lag(dataDir: string) {
  console.log("\n## Event-loop lag, 10 x 2 sentences, steps 8, threads 2\n");
  const srv = await startServer(dataDir, { TTS_WORKERS: "1", TTS_THREADS: "2" });
  const drift: number[] = [];
  let last = performance.now();
  const timer = setInterval(() => { const n = performance.now(); drift.push(n - last - 10); last = n; }, 10);
  const { rtts } = await withHealthProbe(srv.url, async () => { for (let i = 0; i < 10; i++) await speak(srv.url, TEXTS.two, { steps: 8 }); });
  clearInterval(timer);
  console.log(head("probe", "n", "p50 ms", "p99 ms", "max ms", ">20 ms", ">50 ms"));
  for (const [name, a] of [["health RTT", rtts], ["bench timer drift", drift]] as const)
    console.log(row(name, a.length, f(pct(a, 50)), f(pct(a, 99)), f(Math.max(...a)), a.filter((x) => x > 20).length, a.filter((x) => x > 50).length));
  await srv.stop();
}

const modes: Record<string, (d: string) => Promise<void>> = { matrix, conc, queue, wavs, lag };
const want = process.argv[2] ?? "all";
const dataDir = await prepareDataDir();
console.log(`# nguomong bench ${new Date().toISOString()}  ${process.platform}/${process.arch}  runs=${RUNS}`);
try {
  for (const [name, fn] of Object.entries(modes)) if (want === "all" || want === name) await fn(dataDir);
} finally {
  await stopAll();
  await Bun.$`rm -rf ${dataDir}`.quiet().nothrow();
}
