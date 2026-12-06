// Cloudflare quick-tunnel test (trycloudflare, no account). Usage: CLOUDFLARED=/path/to/cloudflared bun bench/tunnel.ts
// Sends a 4096-char Indonesian input as streaming WAV and as SSE through the tunnel and reports TTFA, total and byte arrival over time.
// The API key is generated per run, passed to the server via env and used in headers only; it is never printed.
import { randomBytes } from "node:crypto";
import { f, paragraph, prepareDataDir, sleep, startServer, stopAll } from "./harness";

const CLOUDFLARED = process.env.CLOUDFLARED ?? "cloudflared";
const TUNNEL_WAIT_MS = 90_000;
const apiKey = `bench-${randomBytes(16).toString("hex")}`;

async function startTunnel(local: string): Promise<{ url: string; stop(): void }> {
  const proc = Bun.spawn([CLOUDFLARED, "tunnel", "--no-autoupdate", "--url", local], { stdout: "ignore", stderr: "pipe" });
  const decoder = new TextDecoder();
  let url = "";
  void (async () => {
    for await (const chunk of proc.stderr as ReadableStream<Uint8Array>) {
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(decoder.decode(chunk));
      if (m && !url) url = m[0];
    }
  })();
  const deadline = Date.now() + TUNNEL_WAIT_MS;
  while (Date.now() < deadline) {
    if (url && (await fetch(`${url}/api/health`).then((r) => r.ok, () => false))) return { url, stop: () => proc.kill("SIGTERM") };
    await sleep(1000);
  }
  proc.kill("SIGTERM");
  throw new Error("tunnel did not become reachable");
}

async function run(label: string, base: string, body: object) {
  const t0 = performance.now();
  const res = await fetch(`${base}/v1/audio/speech`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` }, body: JSON.stringify(body),
  });
  const marks: { t: number; bytes: number }[] = [];
  let bytes = 0;
  let ttfa = NaN;
  if (res.body) {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      bytes += chunk.length;
      const t = performance.now() - t0;
      if (Number.isNaN(ttfa)) ttfa = t;
      marks.push({ t, bytes });
    }
  }
  const total = performance.now() - t0;
  const at = (frac: number) => marks.find((m) => m.bytes >= bytes * frac)?.t ?? NaN;
  const distinct = new Set(marks.map((m) => Math.round(m.t / 1000))).size;
  console.log(`| ${label} | ${res.status} | ${f(ttfa / 1000)} | ${f(total / 1000)} | ${(bytes / 1e6).toFixed(1)} | ${marks.length} | ${f(at(0.1) / 1000, 1)} / ${f(at(0.5) / 1000, 1)} / ${f(at(0.9) / 1000, 1)} | ${distinct} |`);
  return { status: res.status, ttfa, total, distinct };
}

const dataDir = await prepareDataDir();
let tunnel: { url: string; stop(): void } | undefined;
try {
  const srv = await startServer(dataDir, { TTS_API_KEYS: apiKey, TRUST_PROXY: "true", TTS_WORKERS: "1", TTS_THREADS: "2", LOG_LEVEL: process.env.BENCH_LOG_LEVEL ?? "warn" });
  tunnel = await startTunnel(srv.url);
  console.log(`tunnel up: ${tunnel.url}\n`);
  console.log("| mode | status | TTFA s | total s | MB | reads | s to 10% / 50% / 90% of bytes | distinct 1 s buckets with data |\n| --- | --- | --- | --- | --- | --- | --- | --- |");
  const input = paragraph();
  const base = { model: "supertonic-3", input, voice: "F1", lang: "id" };
  const alive = async () => console.log(`  origin alive after request: ${await fetch(`${srv.url}/api/health`).then((r) => r.ok, () => false)}`);
  const results = [await run(`wav stream (${input.length} chars)`, tunnel.url, { ...base, response_format: "wav" })];
  await alive();
  results.push(await run(`sse (${input.length} chars)`, tunnel.url, { ...base, stream_format: "sse" }));
  await alive();
  const bad = results.filter((r) => r.status !== 200 || r.distinct < 5);
  console.log(bad.length ? "\nFAIL: a request was not 200 or did not stream incrementally" : "\nPASS: no 524, both responses 200 and arrived incrementally");
  process.exitCode = bad.length ? 1 : 0;
} finally {
  tunnel?.stop();
  await stopAll();
  await Bun.$`rm -rf ${dataDir}`.quiet().nothrow();
}
