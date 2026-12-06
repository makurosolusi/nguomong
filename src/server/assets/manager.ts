import { copyFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { acquireLock } from "./lock.ts";
import { DEFAULT_BACKOFF_MS, downloadAsset } from "./downloader.ts";
import { sha256File, Verifier } from "./verifier.ts";
import type { AssetFile, AssetManifest, AssetProgress, AssetState, AssetStatus } from "./types.ts";

const DEFAULT_CONCURRENCY = 3;
const VERIFIED_FILE = ".verified.json";
const LOCK_FILE = ".pull.lock";

export interface AssetManagerOptions {
  dir: string;
  manifest: AssetManifest;
  baseUrls: string[];
  fetchImpl?: typeof fetch;
  concurrency?: number;
  /** Platform key (`process.platform-process.arch`) whose runtime-lib entries count; entries tagged with any other platform (or any, when this is unset) are ignored. */
  platform?: string;
  /** Retry delays per base URL; tests inject small values. */
  backoffMs?: number[];
  /** Per-request timeouts (see downloader.ts); tests inject small values. */
  connectTimeoutMs?: number;
  idleTimeoutMs?: number;
}

/** Keeps the model files under `dir` present and hash-verified, downloading what is missing. */
export class AssetManager {
  private readonly verifier: Verifier;
  private readonly active = new Map<string, number>();
  private inflight?: Promise<AssetStatus>;
  private readonly files: AssetFile[];

  constructor(private readonly opts: AssetManagerOptions) {
    mkdirSync(opts.dir, { recursive: true });
    this.files = opts.manifest.files.filter((f) => !f.platform || f.platform === opts.platform);
    this.verifier = new Verifier(opts.dir, join(opts.dir, VERIFIED_FILE));
  }

  modelDir(): string {
    return join(this.opts.dir, "model");
  }

  /** Size check plus cached sha256; never downloads. */
  check(): Promise<AssetStatus> {
    return this.status(false);
  }

  /** Full rehash of every file, ignoring the cache. */
  verify(): Promise<AssetStatus> {
    return this.status(true);
  }

  /**
   * Downloads every missing or corrupt file (resuming `.part` files) and returns the final status.
   * A second call while one runs awaits the first (its own callback and signal are not used); another process holding the
   * assets-dir lock makes this throw instead of writing the same `.part` files.
   */
  pull(onProgress?: (p: AssetProgress) => void, signal?: AbortSignal): Promise<AssetStatus> {
    this.inflight ??= (async () => {
      const release = acquireLock(join(this.opts.dir, LOCK_FILE));
      try {
        return await this.runPull(onProgress, signal);
      } finally {
        release();
      }
    })().finally(() => {
      this.inflight = undefined;
    });
    return this.inflight;
  }

  private async runPull(onProgress?: (p: AssetProgress) => void, signal?: AbortSignal): Promise<AssetStatus> {
    const todo = new Set((await this.check()).files.filter((f) => f.state !== "ready").map((f) => f.path));
    const queue = this.files.filter((f) => todo.has(f.path));
    const ctl = new AbortController();
    const forward = () => ctl.abort(signal?.reason);
    if (signal?.aborted) forward();
    signal?.addEventListener("abort", forward, { once: true });
    let failure: unknown;
    const worker = async () => {
      for (let f = queue.shift(); f && !ctl.signal.aborted; f = queue.shift()) {
        try {
          await this.fetchOne(f, ctl.signal, onProgress);
        } catch (e) {
          failure ??= e;
          ctl.abort(e);
        }
      }
    };
    try {
      const n = Math.max(1, Math.min(this.opts.concurrency ?? DEFAULT_CONCURRENCY, queue.length));
      await Promise.all(Array.from({ length: n }, worker));
    } finally {
      signal?.removeEventListener("abort", forward);
      this.verifier.flush();
    }
    if (failure) throw failure;
    return this.check();
  }

  /** Copies hash-verified files from an upstream-layout or flat-release-name directory. */
  async importFrom(srcDir: string): Promise<AssetStatus> {
    for (const f of this.files) {
      if ((await this.verifier.inspect(f)) === "ready") continue;
      const rel = f.path.replace(/^model\//, "");
      const src = [join(srcDir, rel), join(srcDir, f.path), join(srcDir, f.releaseName)].find(
        (p) => existsSync(p) && statSync(p).size === f.size,
      );
      if (!src || (await sha256File(src)) !== f.sha256) continue; // absent or corrupt: left for pull()
      const dest = join(this.opts.dir, f.path);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(src, `${dest}.part`);
      renameSync(`${dest}.part`, dest);
      await this.verifier.record(f);
    }
    this.verifier.flush();
    return this.check();
  }

  private async fetchOne(f: AssetFile, signal: AbortSignal, onProgress?: (p: AssetProgress) => void) {
    const started = performance.now();
    let startBytes: number | undefined;
    this.active.set(f.path, 0);
    try {
      await downloadAsset(f, join(this.opts.dir, f.path), {
        baseUrls: this.opts.baseUrls,
        fetchImpl: this.opts.fetchImpl ?? fetch,
        backoffMs: this.opts.backoffMs ?? DEFAULT_BACKOFF_MS,
        signal,
        connectTimeoutMs: this.opts.connectTimeoutMs,
        idleTimeoutMs: this.opts.idleTimeoutMs,
        onBytes: (done) => {
          startBytes ??= done; // bytes already on disk from a resumed .part are not "speed"
          this.active.set(f.path, done);
          const secs = Math.max((performance.now() - started) / 1000, 1e-3);
          onProgress?.({ path: f.path, bytesDone: done, size: f.size, bytesPerSec: (done - startBytes) / secs });
        },
      });
      await this.verifier.record(f);
    } finally {
      this.active.delete(f.path);
    }
  }

  private async status(force: boolean): Promise<AssetStatus> {
    const files = await Promise.all(
      this.files.map(async (f) => {
        const live = this.active.get(f.path);
        if (live !== undefined) return { path: f.path, state: "downloading" as AssetState, bytesDone: live, size: f.size };
        const state = await this.verifier.inspect(f, force);
        const part = join(this.opts.dir, `${f.path}.part`);
        const bytesDone = state === "ready" ? f.size : existsSync(part) ? statSync(part).size : 0;
        return { path: f.path, state, bytesDone, size: f.size };
      }),
    );
    this.verifier.flush();
    return { ready: files.every((f) => f.state === "ready"), files };
  }
}
