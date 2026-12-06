import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetManager } from "./index.ts";
import type { AssetManifest } from "./types.ts";

// test-only fixture: one 20 kB file behind a server that can stall on the first request
const DATA = Uint8Array.from({ length: 20_000 }, (_, i) => (i * 7 + 3) % 251);
const manifest: AssetManifest = {
  id: "stall-v1", releaseTag: "assets-stall-v1",
  files: [{ path: "model/a.bin", releaseName: "a.bin", sha256: createHash("sha256").update(DATA).digest("hex"), size: DATA.length }],
};

let stallMode: "body" | "headers" | "always" = "body";
let requests = 0;
const ranges: (string | null)[] = [];
const server = Bun.serve({
  port: 0,
  idleTimeout: 0,
  fetch(req) {
    requests++;
    ranges.push(req.headers.get("range"));
    const stall = stallMode === "always" || requests === 1;
    if (stall && stallMode !== "body") return new Promise<Response>(() => undefined); // never answers
    if (stall) return new Response(new ReadableStream({ start(c) { c.enqueue(DATA.slice(0, 5000)); } })); // then goes silent, never closes
    const m = /^bytes=(\d+)-$/.exec(req.headers.get("range") ?? "");
    return m ? new Response(DATA.slice(Number(m[1])), { status: 206 }) : new Response(DATA);
  },
});
const dirs: string[] = [];
afterAll(() => {
  void server.stop(true);
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function run(mode: typeof stallMode, backoffMs = [1, 1]) {
  stallMode = mode;
  requests = 0;
  ranges.length = 0;
  const dir = mkdtempSync(join(tmpdir(), "assets-stall-"));
  dirs.push(dir);
  const mgr = new AssetManager({ dir, manifest, baseUrls: [`http://localhost:${server.port}`], backoffMs, connectTimeoutMs: 100, idleTimeoutMs: 100 });
  return { dir, pull: () => mgr.pull() };
}

describe("downloader stall handling", () => {
  test("a body that stops sending is aborted after the idle timeout, retried and resumed with Range", async () => {
    const { dir, pull } = run("body");
    expect((await pull()).ready).toBe(true);
    expect(ranges).toEqual([null, "bytes=5000-"]);
    expect(new Uint8Array(readFileSync(join(dir, "model/a.bin")))).toEqual(DATA);
    expect(existsSync(join(dir, "model/a.bin.part"))).toBe(false);
  });

  test("a server that never answers is cut by the connect timeout and retried", async () => {
    const { pull } = run("headers");
    expect((await pull()).ready).toBe(true);
    expect(requests).toBe(2);
  });

  test("a mirror that always stalls fails with a stalled error instead of hanging", async () => {
    const { pull } = run("always", [1]);
    await expect(pull()).rejects.toThrow(/stalled: no response for 100 ms/);
    expect(requests).toBe(2);
  });
});

describe("concurrent pulls", () => {
  const fresh = () => {
    stallMode = "body";
    requests = 1; // preset past the stalling first request: everything is served normally
    ranges.length = 0;
    const dir = mkdtempSync(join(tmpdir(), "assets-stall-"));
    dirs.push(dir);
    return { dir, mgr: new AssetManager({ dir, manifest, baseUrls: [`http://localhost:${server.port}`], backoffMs: [1] }) };
  };

  test("a second pull in the same process awaits the in-flight one (one download)", async () => {
    const { dir, mgr } = fresh();
    const [a, b] = await Promise.all([mgr.pull(), mgr.pull()]);
    expect(a).toEqual(b);
    expect(a.ready).toBe(true);
    expect(requests).toBe(2); // one GET on top of the preset
    expect(existsSync(join(dir, ".pull.lock"))).toBe(false);
  });

  test("another live process holding the lock refuses; a dead one is taken over", async () => {
    const { dir, mgr } = fresh();
    writeFileSync(join(dir, ".pull.lock"), String(process.pid)); // a live holder
    await expect(mgr.pull()).rejects.toThrow(/another process/);
    writeFileSync(join(dir, ".pull.lock"), "2147483646"); // no such pid
    expect((await mgr.pull()).ready).toBe(true);
    expect(existsSync(join(dir, ".pull.lock"))).toBe(false);
  });
});
