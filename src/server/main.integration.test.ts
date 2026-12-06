import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config";
import { startServer } from "./main";
import { createLogger } from "./logger";
import { createEngine } from "./tts/service/bootstrap";

// Real engine + real model; skipped when the model is not on this machine.
const MODEL_DIR = process.env.TTS_MODEL_DIR ?? join(homedir(), ".wibu", "tts", "model");
const haveModel = existsSync(join(MODEL_DIR, "onnx"));

test.skipIf(!haveModel)("real engine over HTTP: valid WAV, graceful stop lets the in-flight stream finish", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "nguomong-it-"));
  const { config } = loadConfig([], { DATA_DIR: dataDir, TTS_WORKERS: "1", NODE_ENV: "development" });
  const ready = { ready: true, files: [] };
  const server = await startServer({ ...config, port: 0, host: "127.0.0.1" }, {
    logger: createLogger({ level: "silent", format: "json" }),
    assets: { check: async () => ready, pull: async () => ready, modelDir: () => MODEL_DIR },
    makeEngine: () => createEngine(config, MODEL_DIR),
  });
  try {
    await server.startup.done;
    expect(server.state.isReady()).toBe(true);
    const res = await fetch(`${server.url}/v1/audio/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "tts-1", voice: "alloy", input: "Selamat pagi. Hari ini cuaca cerah sekali." }),
    });
    expect(res.status).toBe(200);
    const stopping = server.stop(); // stop while the body is still streaming
    const wav = new Uint8Array(await res.arrayBuffer());
    await stopping;
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe("WAVE");
    const rate = new DataView(wav.buffer).getUint32(24, true);
    expect(rate).toBe(44100);
    expect((wav.length - 44) / 2 / rate).toBeGreaterThan(1); // more than one second of speech
    const peak = wav.slice(44).reduce((m, _, i, a) => (i % 2 ? m : Math.max(m, Math.abs(new DataView(a.buffer, a.byteOffset).getInt16(i, true)))), 0);
    expect(peak).toBeGreaterThan(1000); // not silence
  } finally {
    await server.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
}, 120_000);
