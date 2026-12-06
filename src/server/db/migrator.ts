import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import type { AppDb } from "./connection";
import { MIGRATIONS, type BundledMigration } from "./migrations.gen";
import { instanceState } from "./schema";

/** drizzle splits a migration file into statements on this marker. */
const STATEMENT_BREAKPOINT = "--> statement-breakpoint";

export interface MigrationStatus {
  total: number;
  applied: number;
  /** Tags of migrations not yet applied, in order. */
  pending: string[];
}

const hashOf = (m: BundledMigration) => createHash("sha256").update(m.sql).digest("hex");
const pendingFrom = (lastWhen: number, list: BundledMigration[]) => list.filter((m) => m.when > lastWhen);

/**
 * Applies pending bundled migrations in one transaction each.
 * Bookkeeping matches drizzle's `__drizzle_migrations` (sha256 `hash`, journal `when` as `created_at`),
 * so a database stays usable by drizzle-kit/drizzle's own migrator. Running it again is a no-op.
 */
export function migrate(db: AppDb, migrations: BundledMigration[] = MIGRATIONS): MigrationStatus {
  const raw = db.$client;
  raw.exec("CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)");
  const last = raw.query("SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1").get() as { created_at: number } | null;
  for (const m of pendingFrom(Number(last?.created_at ?? -1), migrations)) {
    try {
      raw.transaction(() => {
        for (const stmt of m.sql.split(STATEMENT_BREAKPOINT)) if (stmt.trim()) raw.exec(stmt);
        raw.query("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)").run(hashOf(m), m.when);
      })();
    } catch (e) {
      throw new Error(`migration ${m.tag} failed: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    }
  }
  return migrationStatusOf(raw, migrations);
}

function migrationStatusOf(raw: Database, migrations: BundledMigration[]): MigrationStatus {
  const hasTable = raw.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'").get();
  const last = hasTable ? (raw.query("SELECT MAX(created_at) AS w FROM __drizzle_migrations").get() as { w: number | null }) : null;
  const pending = pendingFrom(Number(last?.w ?? -1), migrations).map((m) => m.tag);
  return { total: migrations.length, applied: migrations.length - pending.length, pending };
}

/** Read-only status of a database file; never creates it (a missing file means everything is pending). */
export function migrationStatus(dbPath: string, migrations: BundledMigration[] = MIGRATIONS): MigrationStatus {
  if (!existsSync(dbPath)) return { total: migrations.length, applied: 0, pending: migrations.map((m) => m.tag) };
  const raw = new Database(dbPath, { readonly: true });
  try {
    return migrationStatusOf(raw, migrations);
  } finally {
    raw.close();
  }
}

/** Creates the singleton claim row if absent (the CHECK on `id` keeps it a single row). */
export function ensureInstanceRow(db: AppDb): void {
  db.insert(instanceState).values({ id: 1 }).onConflictDoNothing().run();
}
