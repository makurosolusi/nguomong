// Shared helpers for the P1-10 benchmarks: server lifecycle, one measured request, stats.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dir, "..");
export const MODEL_SRC = process.env.BENCH_MODEL_DIR ?? join(process.env.HOME ?? "", ".wibu/tts/model");
const PEAK_POLL_MS = 100;

export const TEXTS = {
  short: "Selamat pagi, hari ini cuaca di Jakarta sangat cerah.",
  two: "Selamat pagi, hari ini cuaca di Jakarta sangat cerah. Saya akan membacakan berita utama untuk Anda sekarang.",
};
const SENTENCES = [
  "Pemerintah daerah mengumumkan program perbaikan jalan di sepuluh kecamatan mulai bulan depan.",
  "Warga diminta menyiapkan jalur alternatif karena sebagian ruas akan ditutup pada jam sibuk.",
  "Menurut dr. Rina, kebiasaan berjalan kaki setiap pagi dapat menurunkan risiko penyakit jantung.",
  "Harga beras naik menjadi Rp 15.000 per kilogram setelah panen tertunda selama dua minggu.",
  "Pertemuan dijadwalkan pada pukul 08.30 di balai kota, dan semua peserta wajib hadir tepat waktu.",
  "Tim peneliti menemukan bahwa tingkat kelembapan meningkat sebesar 3,5% dibandingkan tahun lalu.",
  "Sekolah-sekolah di wilayah pesisir telah menyiapkan rencana darurat untuk menghadapi musim hujan.",
  "Para pedagang pasar tradisional berharap pembeli kembali ramai setelah renovasi selesai bulan Agustus.",
];
/** Indonesian paragraph of at most `max` chars, cut on a sentence boundary. */
export function paragraph(max = 4096): string {
  let out = "";
  for (let i = 0; ; i++) {
    const next = `${out}${out ? " " : ""}${SENTENCES[i % SENTENCES.length]}`;
    if (next.length > max) return out;
    out = next;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function pct(a: number[], p: number): number {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] as number;
}
export const median = (a: number[]) => pct(a, 50);

export async function freePort(): Promise<number> {
  const s = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = s.port as number;
  await s.stop(true);
  return port;
}

const rssMbOf = async (pid: number) => {
  const out = await Bun.$`ps -o rss= -p ${pid}`.quiet().nothrow().text();
  return Number(out.trim()) / 1024 || 0;
};

const live = new Set<Server>();
/** Stops every server this process started (call from a finally block). */
export const stopAll = () => Promise.all([...live].map((s) => s.stop()));

export interface Server {
  url: string;
  pid: number;
  /** Highest sampled RSS (MB) since start or the last resetPeak(). */
  peakRssMb(): number;
  resetPeak(): void;
  rssMb(): Promise<number>;
  stop(): Promise<void>;
}

/** Copies the model into a fresh DATA_DIR via the real `assets import` command. */
export async function prepareDataDir(): Promise<string> {
  const dataDir = mkdtempSync(join(tmpdir(), "nguomong-bench-"));
  const r = await Bun.$`bun src/server/main.ts assets import ${MODEL_SRC}`.cwd(ROOT).env({ ...process.env, DATA_DIR: dataDir }).quiet().nothrow();
  if (r.exitCode !== 0) throw new Error(`assets import failed: ${r.stderr.toString()}`);
  return dataDir;
}

/** Starts the server from source on a free port and waits for /api/ready. */
export async function startServer(dataDir: string, env: Record<string, string> = {}): Promise<Server> {
  const port = await freePort();
  const proc = Bun.spawn(["bun", "src/server/main.ts", "serve"], {
    cwd: ROOT, stdout: process.env.BENCH_SERVER_LOGS ? "inherit" : "ignore", stderr: "inherit",
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DATA_DIR: dataDir, ASSETS_AUTO_DOWNLOAD: "false", LOG_LEVEL: "warn", LOG_FORMAT: "json", ...env },
  });
  const url = `http://127.0.0.1:${port}`;
  let peak = 0;
  const timer = setInterval(() => void rssMbOf(proc.pid).then((m) => (peak = Math.max(peak, m))), PEAK_POLL_MS);
  const stop = async () => {
    clearInterval(timer);
    proc.kill("SIGTERM");
    await Promise.race([proc.exited, sleep(5000).then(() => proc.kill("SIGKILL"))]);
  };
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`server exited early (code ${proc.exitCode})`);
    if (Date.now() > deadline) { await stop(); throw new Error("server not ready within 120 s"); }
    const ok = await fetch(`${url}/api/ready`).then((r) => r.status === 200, () => false);
    if (ok) break;
    await sleep(200);
  }
  const srv: Server = {
    url, pid: proc.pid, peakRssMb: () => peak, resetPeak: () => (peak = 0), rssMb: () => rssMbOf(proc.pid),
    stop: async () => { live.delete(srv); await stop(); },
  };
  live.add(srv);
  return srv;
}

export interface Sample {
  status: number;
  code?: string;
  retryAfter?: string;
  queueMs: number;
  /** ms from request start to the first body byte. */
  ttfa: number;
  total: number;
  bytes: number;
  audioSec: number;
  rtf: number;
}

export interface SpeechOpts { steps?: number; format?: "wav" | "pcm"; seed?: number; headers?: Record<string, string>; save?: string }

/** One streamed /v1/audio/speech call, timed from the client side. */
export async function speak(url: string, input: string, o: SpeechOpts = {}): Promise<Sample> {
  const t0 = performance.now();
  const res = await fetch(`${url}/v1/audio/speech`, {
    method: "POST", headers: { "content-type": "application/json", ...o.headers },
    body: JSON.stringify({ model: "supertonic-3", input, voice: "F1", lang: "id", response_format: o.format ?? "wav", steps: o.steps, seed: o.seed }),
  });
  if (res.status !== 200) {
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
    const t = performance.now() - t0;
    return { status: res.status, code: body.error?.code, retryAfter: res.headers.get("retry-after") ?? undefined, queueMs: 0, ttfa: t, total: t, bytes: 0, audioSec: 0, rtf: NaN };
  }
  const parts: Uint8Array[] = [];
  let ttfa = NaN, bytes = 0;
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const r = await reader.read().catch((e: { code?: string }) => ({ done: true, value: undefined, err: e.code ?? "stream_error" }));
    if ("err" in r) return { status: 0, code: r.err, queueMs: 0, ttfa, total: performance.now() - t0, bytes, audioSec: 0, rtf: NaN };
    const { done, value } = r;
    if (done || !value) break;
    if (Number.isNaN(ttfa)) ttfa = performance.now() - t0;
    bytes += value.length;
    if (o.save) parts.push(value);
  }
  const total = performance.now() - t0;
  const rate = Number(res.headers.get("x-audio-sample-rate"));
  const header = o.format === "pcm" ? 0 : 44; // streaming WAV header; s16le mono
  const audioSec = (bytes - header) / (rate * 2);
  if (o.save) await Bun.write(o.save, Buffer.concat(parts));
  return { status: 200, queueMs: Number(res.headers.get("x-queue-ms")), ttfa, total, bytes, audioSec, rtf: total / 1000 / audioSec };
}

/** Polls /api/health back-to-back while `work` runs; the round trip is an upper bound on event-loop lag. */
export async function withHealthProbe<T>(url: string, work: () => Promise<T>): Promise<{ result: T; rtts: number[] }> {
  const rtts: number[] = [];
  let run = true;
  const loop = (async () => {
    while (run) {
      const t = performance.now();
      await fetch(`${url}/api/health`).then((r) => r.text(), () => "");
      rtts.push(performance.now() - t);
      await sleep(10);
    }
  })();
  const result = await work();
  run = false;
  await loop;
  return { result, rtts };
}

export const f = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : "n/a");
export const row = (...c: (string | number)[]) => `| ${c.join(" | ")} |`;
