import { Database } from "bun:sqlite";
import { chmodSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";

const DB_FILE_MODE = 0o600;

/** Consistent online copy via `VACUUM INTO` (safe while a server writes). The target must not exist. */
export function backupDb(dbPath: string, outFile: string): void {
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  if (existsSync(outFile)) throw new Error(`${outFile} already exists; choose another file`);
  mkdirSync(dirname(outFile), { recursive: true });
  const src = new Database(dbPath, { readonly: true });
  try {
    src.query("VACUUM INTO ?").run(outFile);
  } finally {
    src.close();
  }
  chmodSync(outFile, DB_FILE_MODE);
}

/** Returns "ok" or the first problem SQLite reports; throws if the file is not a SQLite database. */
export function integrityCheck(file: string): string {
  const db = new Database(file, { readonly: true });
  try {
    return (db.query("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
  } finally {
    db.close();
  }
}

/**
 * True when another connection (a running server) has the database open. A WAL database in exclusive locking mode
 * cannot be opened while other connections use it, so a failed read means someone else holds it.
 */
export function isDbInUse(dbPath: string): boolean {
  if (!existsSync(dbPath)) return false;
  const db = new Database(dbPath);
  try {
    db.exec("PRAGMA busy_timeout = 0");
    db.exec("PRAGMA locking_mode = EXCLUSIVE");
    db.query("SELECT COUNT(*) FROM sqlite_master").get();
    db.exec("BEGIN IMMEDIATE; COMMIT");
    return false;
  } catch (e) {
    if (e instanceof Error && /locked|busy/i.test(e.message)) return true;
    throw e;
  } finally {
    db.close();
  }
}

/**
 * Replaces the database with `file` after an integrity check. The previous file is kept as `<db>.pre-restore`.
 * Callers must ensure no server holds the database (`isDbInUse`).
 */
export function restoreDb(dbPath: string, file: string): { previous?: string } {
  if (!existsSync(file)) throw new Error(`backup file not found: ${file}`);
  const verdict = integrityCheck(file);
  if (verdict !== "ok") throw new Error(`${file} failed integrity_check: ${verdict}`);
  mkdirSync(dirname(dbPath), { recursive: true });
  let previous: string | undefined;
  if (existsSync(dbPath)) {
    previous = `${dbPath}.pre-restore`;
    rmSync(previous, { force: true });
    backupDb(dbPath, previous); // VACUUM INTO also folds in any uncheckpointed WAL

  }
  // Stale -wal/-shm from the old database must not be replayed onto the restored one.
  for (const ext of ["-wal", "-shm"]) rmSync(`${dbPath}${ext}`, { force: true });
  const staging = `${dbPath}.restoring`;
  copyFileSync(file, staging);
  chmodSync(staging, DB_FILE_MODE);
  renameSync(staging, dbPath);
  return { previous };
}
