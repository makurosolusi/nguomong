import { createHash } from "node:crypto";
import { createReadStream, readFileSync, renameSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { AssetFile } from "./types.ts";

interface CacheEntry { size: number; mtimeMs: number; sha256: string }

/** Streams a file through sha256 and returns the hex digest. */
export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Per-file verification with a `.verified.json` cache keyed by path + size + mtime. */
export class Verifier {
  private entries: Record<string, CacheEntry> = {};
  private dirty = false;

  constructor(private readonly root: string, private readonly cacheFile: string) {
    try {
      this.entries = JSON.parse(readFileSync(cacheFile, "utf8")) as Record<string, CacheEntry>;
    } catch {
      // The cache is advisory: a missing or unreadable file only means everything is rehashed.
      this.entries = {};
    }
  }

  /** Classifies one file; `force` ignores the cache and rehashes. */
  async inspect(f: AssetFile, force = false): Promise<"ready" | "missing" | "corrupt"> {
    const st = await stat(join(this.root, f.path)).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      throw new Error(`cannot stat asset ${f.path}: ${e.message}`, { cause: e });
    });
    if (!st) return "missing";
    if (st.size !== f.size) return "corrupt";
    const c = this.entries[f.path];
    if (!force && c && c.size === st.size && c.mtimeMs === st.mtimeMs && c.sha256 === f.sha256) return "ready";
    if ((await sha256File(join(this.root, f.path))) !== f.sha256) {
      this.forget(f.path);
      return "corrupt";
    }
    this.entries[f.path] = { size: st.size, mtimeMs: st.mtimeMs, sha256: f.sha256 };
    this.dirty = true;
    return "ready";
  }

  /** Records a file whose hash was just verified (download/import). */
  async record(f: AssetFile): Promise<void> {
    const st = await stat(join(this.root, f.path));
    this.entries[f.path] = { size: st.size, mtimeMs: st.mtimeMs, sha256: f.sha256 };
    this.dirty = true;
  }

  forget(path: string): void {
    if (delete this.entries[path]) this.dirty = true;
  }

  /** Persists the cache atomically when something changed. */
  flush(): void {
    if (!this.dirty) return;
    const tmp = `${this.cacheFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.entries));
    renameSync(tmp, this.cacheFile);
    this.dirty = false;
  }
}
