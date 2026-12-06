import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname } from "node:path";
import type { AssetFile } from "./types.ts";

export const DEFAULT_BACKOFF_MS = [1000, 4000, 16000];
const HASH_ATTEMPTS = 2; // one fetch plus one refetch on a bad hash

export class NotFoundError extends Error {}
export class HashMismatchError extends Error {}

export interface DownloadOptions {
  baseUrls: string[];
  fetchImpl: typeof fetch;
  backoffMs: number[];
  signal?: AbortSignal;
  /** Called with the total bytes now on disk for this file. */
  onBytes: (done: number) => void;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Fetches one URL into `part`, resuming with a Range request; leaves a complete, hash-verified file. */
async function fetchToPart(url: string, part: string, f: AssetFile, o: DownloadOptions): Promise<void> {
  let have = existsSync(part) ? statSync(part).size : 0;
  if (have > f.size) { rmSync(part); have = 0; }
  let body: ReadableStream<Uint8Array> | null = null;
  if (have < f.size) {
    const res = await o.fetchImpl(url, { headers: have > 0 ? { Range: `bytes=${have}-` } : {}, signal: o.signal });
    if (res.status === 404) throw new NotFoundError("HTTP 404");
    if (res.status === 416) { rmSync(part, { force: true }); throw new Error("HTTP 416, restarting file"); }
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    if (res.status !== 206) have = 0; // server ignored Range: restart the file from zero
    body = res.body;
  }
  const hash = createHash("sha256");
  if (have > 0) for await (const c of createReadStream(part, { end: have - 1 })) hash.update(c);
  o.onBytes(have);
  if (body) {
    const fh = await open(part, have > 0 ? "a" : "w");
    try {
      for await (const chunk of body) {
        await fh.write(chunk);
        hash.update(chunk);
        have += chunk.length;
        o.onBytes(have);
      }
    } finally {
      await fh.close();
    }
  }
  if (have !== f.size) throw new Error(`incomplete download: ${have} of ${f.size} bytes`);
  if (hash.digest("hex") !== f.sha256) {
    rmSync(part, { force: true });
    throw new HashMismatchError("sha256 mismatch");
  }
}

/** Tries each base URL in order (retry with backoff on transient errors; 404 skips to the next). */
async function fromAnyBase(f: AssetFile, part: string, o: DownloadOptions): Promise<void> {
  const failures: string[] = [];
  for (const base of o.baseUrls) {
    const url = `${base.replace(/\/+$/, "")}/${f.releaseName}`;
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchToPart(url, part, f, o);
      } catch (e) {
        if (o.signal?.aborted) throw e;
        const msg = (e as Error).message;
        if (e instanceof HashMismatchError) throw new HashMismatchError(`${f.path}: ${url}: ${msg}`, { cause: e });
        if (e instanceof NotFoundError || attempt >= o.backoffMs.length) {
          failures.push(`${url}: ${msg}`);
          break;
        }
        await sleep(o.backoffMs[attempt] ?? 0, o.signal);
      }
    }
  }
  throw new Error(`failed to download ${f.path} (${f.releaseName}); ${failures.join("; ")}`);
}

/** Downloads one asset to `dest` via `<dest>.part`, then renames it atomically. */
export async function downloadAsset(f: AssetFile, dest: string, o: DownloadOptions): Promise<void> {
  const part = `${dest}.part`;
  mkdirSync(dirname(dest), { recursive: true });
  for (let round = 1; ; round++) {
    try {
      await fromAnyBase(f, part, o);
      renameSync(part, dest);
      return;
    } catch (e) {
      if (!(e instanceof HashMismatchError) || round >= HASH_ATTEMPTS) throw e;
    }
  }
}
