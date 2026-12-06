import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { AssetManager } from "./index.ts";
import type { AssetManifest } from "./types.ts";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) % 251);

const CONTENT: Record<string, Uint8Array<ArrayBuffer>> = {
  "onnx__a.onnx": bytes(200_000, 1),
  "onnx__b.json": bytes(5_000, 2),
  "voice_styles__F1.json": bytes(3_000, 3),
};
const manifest: AssetManifest = {
  id: "test-v1",
  releaseTag: "assets-test-v1",
  files: Object.entries(CONTENT).map(([releaseName, b]) => ({
    path: `model/${releaseName.replace("__", "/")}`,
    releaseName,
    sha256: sha(b),
    size: b.length,
  })),
};
const fileA = manifest.files[0]!;

/** Fixture server state, reset per test. */
let honorRange = true;
let missing = new Set<string>();
let corruptFirst = 0; // serve bad bytes for fileA's first N requests
let ranges: (string | null)[] = [];
const server = Bun.serve({
  port: 0,
  fetch(req) {
    const name = new URL(req.url).pathname.split("/").pop()!;
    const body = CONTENT[name];
    if (!body || missing.has(name)) return new Response("nope", { status: 404 });
    const range = req.headers.get("range");
    let data = body;
    if (name === fileA.releaseName) {
      ranges.push(range);
      if (ranges.length <= corruptFirst) data = body.map((v) => v ^ 0xff);
    }
    const m = range && /^bytes=(\d+)-$/.exec(range);
    if (honorRange && m) return new Response(data.slice(Number(m[1])), { status: 206 });
    return new Response(data);
  },
});
const base = `http://localhost:${server.port}`;

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "assets-test-"));
  dirs.push(d);
  return d;
};
const make = (dir: string, baseUrls = [base]) =>
  new AssetManager({ dir, manifest, baseUrls, backoffMs: [1, 1, 1] });

beforeAll(() => { honorRange = true; });
afterEach(() => { honorRange = true; missing = new Set(); corruptFirst = 0; ranges = []; });
afterAll(() => {
  void server.stop(true);
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("AssetManager", () => {
  test("check reports missing files and modelDir", async () => {
    const dir = tmp();
    const mgr = make(dir);
    const st = await mgr.check();
    expect(st.ready).toBe(false);
    expect(st.files.map((f) => f.state)).toEqual(["missing", "missing", "missing"]);
    expect(mgr.modelDir()).toBe(join(dir, "model"));
  });

  test("fresh download verifies, reports progress and is ready", async () => {
    const dir = tmp();
    const progress: { path: string; bytesDone: number; bytesPerSec: number }[] = [];
    const st = await make(dir).pull((p) => progress.push(p));
    expect(st.ready).toBe(true);
    expect(new Uint8Array(readFileSync(join(dir, fileA.path)))).toEqual(CONTENT[fileA.releaseName]!);
    expect(existsSync(join(dir, `${fileA.path}.part`))).toBe(false);
    const last = progress.filter((p) => p.path === fileA.path).at(-1)!;
    expect(last.bytesDone).toBe(fileA.size);
    expect(last.bytesPerSec).toBeGreaterThan(0);
  });

  test("resumes a partial .part with a Range request", async () => {
    const dir = tmp();
    const dest = join(dir, fileA.path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(`${dest}.part`, CONTENT[fileA.releaseName]!.slice(0, 1234));
    expect((await make(dir).pull()).ready).toBe(true);
    expect(ranges).toEqual(["bytes=1234-"]);
    expect(new Uint8Array(readFileSync(dest))).toEqual(CONTENT[fileA.releaseName]!);
  });

  test("restarts the file when the server ignores Range", async () => {
    honorRange = false;
    const dir = tmp();
    const dest = join(dir, fileA.path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(`${dest}.part`, CONTENT[fileA.releaseName]!.slice(0, 1234));
    expect((await make(dir).pull()).ready).toBe(true);
    expect(ranges).toEqual(["bytes=1234-"]);
    expect(new Uint8Array(readFileSync(dest))).toEqual(CONTENT[fileA.releaseName]!);
  });

  test("bad hash is refetched once and then succeeds", async () => {
    corruptFirst = 1;
    const st = await make(tmp()).pull();
    expect(st.ready).toBe(true);
    expect(ranges).toEqual([null, null]);
  });

  test("persistent bad hash fails with an error naming file and URL", async () => {
    corruptFirst = Infinity;
    const dir = tmp();
    const err = await make(dir).pull().then(() => null, (e: Error) => e);
    expect(err?.message).toContain(fileA.path);
    expect(err?.message).toContain(`${base}/${fileA.releaseName}`);
    expect(err?.message).toContain("sha256");
    expect(existsSync(join(dir, `${fileA.path}.part`))).toBe(false);
  });

  test("falls back to the second base URL when the first 404s", async () => {
    const dead = Bun.serve({ port: 0, fetch: () => new Response("gone", { status: 404 }) });
    try {
      const dir = tmp();
      const st = await make(dir, [`http://localhost:${dead.port}`, base]).pull();
      expect(st.ready).toBe(true);
    } finally {
      void dead.stop(true);
    }
  });

  test("abort rejects and keeps no final file", async () => {
    const slow = Bun.serve({
      port: 0,
      fetch: () => new Response(new ReadableStream({ start() { /* never ends */ } })),
    });
    try {
      const dir = tmp();
      const ctl = new AbortController();
      const run = make(dir, [`http://localhost:${slow.port}`]).pull(undefined, ctl.signal);
      setTimeout(() => ctl.abort(), 50);
      const err = await run.then(() => null, (e: Error) => e);
      expect(err?.name).toBe("AbortError");
      expect(existsSync(join(dir, fileA.path))).toBe(false);
    } finally {
      void slow.stop(true);
    }
  });

  test("importFrom accepts the upstream layout and verifies hashes", async () => {
    const src = tmp();
    for (const f of manifest.files) {
      const rel = f.path.replace(/^model\//, "");
      mkdirSync(dirname(join(src, rel)), { recursive: true });
      writeFileSync(join(src, rel), CONTENT[f.releaseName]!);
    }
    writeFileSync(join(src, "onnx/b.json"), bytes(5_000, 99)); // same size, wrong content
    const dir = tmp();
    const st = await make(dir).importFrom(src);
    expect(st.files.map((f) => f.state)).toEqual(["ready", "missing", "ready"]);
    expect(statSync(join(dir, fileA.path)).size).toBe(fileA.size);
  });

  test("importFrom accepts flat release names", async () => {
    const src = tmp();
    for (const [name, b] of Object.entries(CONTENT)) writeFileSync(join(src, name), b);
    expect((await make(tmp()).importFrom(src)).ready).toBe(true);
  });

  test("check reports corrupt files (wrong size and wrong content)", async () => {
    const dir = tmp();
    const mgr = make(dir);
    await mgr.pull();
    writeFileSync(join(dir, manifest.files[1]!.path), "short");
    const same = join(dir, manifest.files[2]!.path);
    writeFileSync(same, bytes(manifest.files[2]!.size, 77));
    const st = await make(dir).check();
    expect(st.files.map((f) => f.state)).toEqual(["ready", "corrupt", "corrupt"]);
    expect(st.ready).toBe(false);
  });

  test("cached verification skips rehash; verify() rehashes", async () => {
    const dir = tmp();
    const p = join(dir, fileA.path);
    await make(dir).pull();
    utimesSync(p, 1_700_000_000, 1_700_000_000);
    await make(dir).verify(); // re-records the cache with the pinned mtime
    // Same size, same mtime, different content: only a rehash can notice.
    writeFileSync(p, bytes(fileA.size, 55));
    utimesSync(p, 1_700_000_000, 1_700_000_000);
    expect((await make(dir).check()).files[0]!.state).toBe("ready");
    expect((await make(dir).verify()).files[0]!.state).toBe("corrupt");
  });
});
