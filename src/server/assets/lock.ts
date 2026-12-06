import { readFileSync, rmSync, writeFileSync } from "node:fs";

/** True when a process with this pid exists (EPERM still means it exists). */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Takes an exclusive lock file (O_EXCL) holding our pid and returns its release function.
 * A lock whose pid is gone is stale (crash, kill -9) and is taken over. Staleness is judged by pid liveness, not age:
 * a download can legitimately run for a long time without touching the file (ponytail: pid reuse could keep a dead lock alive; delete the file by hand).
 */
export function acquireLock(path: string): () => void {
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(path, String(process.pid), { flag: "wx" });
      return () => rmSync(path, { force: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw new Error(`cannot create lock file ${path}`, { cause: e });
      const holder = Number(readFileSync(path, "utf8"));
      if (attempt > 0 || (Number.isInteger(holder) && holder > 0 && alive(holder)))
        throw new Error(`another process (pid ${holder}) is already downloading assets (lock file ${path})`);
      rmSync(path, { force: true }); // stale: holder is gone
    }
  }
}
