import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FAKE_RATE } from "./app.fixtures";
import { loadConfig } from "./config";
import { startServer, type RunningServer } from "./main";
import { createLogger } from "./logger";
import type { SpeechEngine } from "./tts/service";

// Real HTTP over a real socket (app.handle bypasses Bun's connection timers) with a client that stops reading.
const INPUT = `Selamat pagi semuanya. ${"Hari ini cuaca sangat cerah sekali dan kita akan belajar bersama. ".repeat(14)}`;
const SYNTH_SECONDS = 30; // 30 s of audio per chunk = 5 MB, far more than the loopback socket buffers hold
const GAP_MS = 3500;
const STALL_MS = 3500;

const dirs: string[] = [];
const servers: RunningServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function boot(idleTimeoutSec: number, gapMs: number): Promise<RunningServer> {
  const dataDir = mkdtempSync(join(tmpdir(), "nguomong-stream-"));
  dirs.push(dataDir);
  const { config } = loadConfig([], { DATA_DIR: dataDir, TTS_WORKERS: "1" });
  let calls = 0;
  const engine = {
    sampleRate: FAKE_RATE,
    stats: () => ({ workers: 1, warm: 1, queued: 0, active: 0 }),
    synth: async () => {
      if (calls++ > 0) await Bun.sleep(gapMs);
      return new Float32Array(FAKE_RATE * SYNTH_SECONDS);
    },
    close: async () => undefined,
  } satisfies SpeechEngine & { close(): Promise<void> };
  const ready = { ready: true, files: [] };
  const server = await startServer({ ...config, port: 0, host: "127.0.0.1", idleTimeoutSec }, {
    logger: createLogger({ level: "silent", format: "json" }),
    assets: { check: async () => ready, pull: async () => ready, modelDir: () => dataDir },
    makeEngine: async () => engine,
  });
  servers.push(server);
  await server.startup.done;
  return server;
}

/** POSTs a speech request, stops reading after the first bytes for `stallMs`, and reports whether the chunked body ended cleanly. */
function download(url: string, stallMs: number): Promise<{ complete: boolean; bytes: number }> {
  const { port } = new URL(url);
  const payload = JSON.stringify({ model: "tts-1", input: INPUT, voice: "F1", response_format: "wav" });
  return new Promise((resolve) => {
    const sock = net.connect(Number(port), "127.0.0.1");
    let bytes = 0;
    let tail = "";
    let stalled = false;
    sock.write(`POST /v1/audio/speech HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(payload)}\r\n\r\n${payload}`);
    sock.on("data", (d: Buffer) => {
      bytes += d.length;
      tail = (tail + d.toString("latin1")).slice(-8);
      if (tail.endsWith("0\r\n\r\n")) return resolve({ complete: true, bytes }), sock.destroy();
      if (!stalled && stallMs > 0) {
        stalled = true;
        sock.pause();
        setTimeout(() => sock.resume(), stallMs);
      }
    });
    sock.on("close", () => resolve({ complete: false, bytes }));
    sock.on("error", () => undefined); // a reset shows up as `close`
  });
}

test("idle timeout 0: a gap between chunks and a stalled reader still get the whole body", async () => {
  const server = await boot(0, GAP_MS);
  const r = await download(server.url, STALL_MS);
  expect(r.complete).toBe(true);
  expect(r.bytes).toBeGreaterThan(SYNTH_SECONDS * FAKE_RATE * 2 * 4); // 5 chunks of 16-bit audio, and then some
}, 60_000);

test("idle timeout is the configured value: a reader that stalls longer than it is cut off", async () => {
  const server = await boot(2, 0);
  const r = await download(server.url, STALL_MS + 3000);
  expect(r.complete).toBe(false);
}, 60_000);
