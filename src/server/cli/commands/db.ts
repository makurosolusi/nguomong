import { join, resolve } from "node:path";
import type { AppConfig } from "../../config";
import { backupDb, integrityCheck, isDbInUse, restoreDb } from "../../db/backup";
import { defaultDbPath, openDb } from "../../db/connection";
import { migrate, migrationStatus } from "../../db/migrator";
import { confirm } from "../prompt";
import { addCommand, CliError } from "../registry";

const EXIT_USAGE = 2;
const EXIT_UNAVAILABLE = 69;

/** `dbPath` once the config layer provides it (Phase 2 T2); until then `$DATA_DIR/app.db`. */
const dbPathOf = (config: AppConfig): string => resolve((config as { dbPath?: string }).dbPath ?? defaultDbPath(config.dataDir));

const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");

addCommand(
  { path: ["migrate"], summary: "Show migration status (default) or apply pending migrations", usage: "[status|up]", maxArgs: 1, examples: ["nguomong migrate status --json", "nguomong migrate up"] },
  (ctx) => {
    const action = ctx.args[0] ?? "status";
    if (action !== "status" && action !== "up") throw new CliError(`unknown migrate action "${action}" (expected status or up)`, EXIT_USAGE);
    const path = dbPathOf(ctx.config);
    let status = migrationStatus(path);
    if (action === "up") {
      const db = openDb(path);
      try {
        status = migrate(db);
      } finally {
        db.$client.close();
      }
    }
    if (ctx.json) return void ctx.io.out(JSON.stringify({ path, ...status }, null, 2));
    ctx.io.out(`database: ${path}`);
    ctx.io.out(`${status.applied}/${status.total} migrations applied${status.pending.length ? `; pending: ${status.pending.join(", ")}` : ""}`);
    if (action === "status" && status.pending.length) ctx.io.out("run 'migrate up' (the server also migrates at start)");
  },
);

addCommand({ path: ["db", "path"], summary: "Print the database file path", examples: ["nguomong db path"] }, (ctx) => {
  ctx.io.out(dbPathOf(ctx.config));
});

addCommand(
  { path: ["db", "backup"], summary: "Write a consistent copy of the database (safe while the server runs)", usage: "[file]", maxArgs: 1, examples: ["nguomong db backup ./app-backup.db"] },
  (ctx) => {
    const path = dbPathOf(ctx.config);
    const out = resolve(ctx.args[0] ?? join(ctx.config.dataDir, "backups", `app-${stamp()}.db`));
    try {
      backupDb(path, out);
    } catch (e) {
      throw new CliError(`backup failed: ${e instanceof Error ? e.message : String(e)}`, EXIT_UNAVAILABLE);
    }
    ctx.io.out(ctx.json ? JSON.stringify({ path, backup: out }) : `backup written to ${out}`);
  },
);

addCommand(
  {
    path: ["db", "restore"], summary: "Replace the database with a backup file (the server must be stopped)", usage: "<file>", minArgs: 1, maxArgs: 1,
    examples: ["nguomong db restore ./app-backup.db --yes"],
  },
  async (ctx) => {
    const path = dbPathOf(ctx.config);
    const file = resolve(ctx.args[0] as string);
    let verdict: string;
    try {
      verdict = integrityCheck(file);
    } catch (e) {
      throw new CliError(`${file} is not a readable SQLite database: ${e instanceof Error ? e.message : String(e)}`, EXIT_USAGE);
    }
    if (verdict !== "ok") throw new CliError(`${file} failed integrity_check: ${verdict}`, EXIT_USAGE);
    if (isDbInUse(path)) throw new CliError(`${path} is in use (is the server running?). Stop it before restoring.`, EXIT_UNAVAILABLE);
    if (!confirm(`Replace ${path} with ${file}? The current database is kept as ${path}.pre-restore.`, { yes: ctx.flags.yes === true, isTTY: ctx.io.isTTY })) throw new CliError("aborted", 1);
    const { previous } = restoreDb(path, file);
    ctx.io.out(ctx.json ? JSON.stringify({ path, restoredFrom: file, previous: previous ?? null }) : `restored ${path} from ${file}${previous ? ` (previous kept as ${previous})` : ""}`);
  },
);

addCommand({ path: ["db", "vacuum"], summary: "Compact the database file", examples: ["nguomong db vacuum"] }, (ctx) => {
  const path = dbPathOf(ctx.config);
  if (isDbInUse(path)) throw new CliError(`${path} is in use (is the server running?). Stop it before vacuuming.`, EXIT_UNAVAILABLE);
  const db = openDb(path);
  try {
    db.$client.exec("VACUUM");
  } finally {
    db.$client.close();
  }
  ctx.io.out("vacuumed");
});
