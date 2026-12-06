import { Database } from "bun:sqlite";
import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

/** Drizzle handle over a bun:sqlite connection; the raw connection is `db.$client`. */
export type AppDb = BunSQLiteDatabase<typeof schema> & { $client: Database };

/** Owner-only: the DB holds password hashes, sessions and provider secrets (D19). */
const DB_FILE_MODE = 0o600;
/** How long a writer waits on a lock before SQLITE_BUSY. */
const BUSY_TIMEOUT_MS = 5000;

/** Default database file for a data dir (`$DATA_DIR/app.db`). */
export const defaultDbPath = (dataDir: string): string => `${dataDir.replace(/\/+$/, "")}/app.db`;

/** Creates the file with mode 0600 before SQLite does (SQLite would use the umask). */
function createPrivateFile(path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  closeSync(openSync(path, "a", DB_FILE_MODE));
  chmodSync(path, DB_FILE_MODE); // openSync's mode is masked by the umask; make it exact
}

/** Opens (creating if needed) the app database: WAL, foreign keys on, busy timeout. Use ":memory:" in tests. */
export function openDb(path: string): AppDb {
  if (path !== ":memory:" && !existsSync(path)) createPrivateFile(path);
  const sqlite = new Database(path, { create: true, strict: true });
  sqlite.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  sqlite.exec("PRAGMA journal_mode = WAL");
  sqlite.exec("PRAGMA synchronous = NORMAL");
  sqlite.exec("PRAGMA foreign_keys = ON");
  return drizzle({ client: sqlite, schema }) as AppDb;
}
