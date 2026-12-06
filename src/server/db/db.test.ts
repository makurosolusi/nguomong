import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderMigrations, GEN_PATH } from "../../../scripts/db-bundle";
import { backupDb, isDbInUse, restoreDb } from "./backup";
import { openDb, type AppDb } from "./connection";
import { MIGRATIONS } from "./migrations.gen";
import { ensureInstanceRow, migrate, migrationStatus } from "./migrator";
import { settings } from "./schema";

const dirs: string[] = [];
const open: AppDb[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ngm-db-"));
  dirs.push(d);
  return d;
};
const fresh = (path = ":memory:") => {
  const db = openDb(path);
  open.push(db);
  return db;
};
const names = (db: AppDb, type: string) => (db.$client.query("SELECT name FROM sqlite_master WHERE type = ?").all(type) as { name: string }[]).map((r) => r.name);

afterEach(() => {
  for (const db of open.splice(0)) db.$client.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("migrator", () => {
  test("applies everything once, then is a no-op", () => {
    const db = fresh();
    expect(migrate(db)).toEqual({ total: MIGRATIONS.length, applied: MIGRATIONS.length, pending: [] });
    const rows = () => db.$client.query("SELECT id, hash, created_at FROM __drizzle_migrations").all();
    const first = rows();
    expect(first).toHaveLength(MIGRATIONS.length);
    expect(migrate(db).pending).toEqual([]);
    expect(rows()).toEqual(first);
  });

  test("migrationStatus reads a file without creating it", () => {
    const path = join(tmp(), "none.db");
    expect(migrationStatus(path).pending).toEqual(MIGRATIONS.map((m) => m.tag));
    expect(Bun.file(path).size).toBe(0);
    expect(() => statSync(path)).toThrow();
  });

  test("generated bundle matches the drizzle journal and SQL files", async () => {
    expect(await Bun.file(GEN_PATH).text()).toBe(await renderMigrations());
  });
});

describe("schema", () => {
  test("has the designed tables and indexes", () => {
    const db = fresh();
    migrate(db);
    expect(names(db, "table")).toEqual(
      expect.arrayContaining(["user", "session", "account", "verification", "apikey", "settings", "instance_state", "claim_session", "audit_log", "api_usage_daily"]),
    );
    expect(names(db, "index")).toEqual(
      expect.arrayContaining(["audit_log_action_idx", "audit_log_actor_idx", "api_usage_user_day_idx", "claim_session_expires_idx"]),
    );
    const pk = db.$client.query("SELECT name FROM pragma_table_info('api_usage_daily') WHERE pk > 0 ORDER BY pk").all();
    expect(pk).toEqual([{ name: "day" }, { name: "subject" }]);
  });

  test("instance row is a singleton: ensure is idempotent, CHECK rejects id=2 and bad state", () => {
    const db = fresh();
    migrate(db);
    ensureInstanceRow(db);
    ensureInstanceRow(db);
    expect(db.$client.query("SELECT id, state, wizard_json FROM instance_state").all()).toEqual([{ id: 1, state: "unclaimed", wizard_json: "{}" }]);
    expect(() => db.$client.exec("INSERT INTO instance_state (id) VALUES (2)")).toThrow(/CHECK/i);
    expect(() => db.$client.exec("UPDATE instance_state SET state = 'bogus'")).toThrow(/CHECK/i);
  });

  test("foreign keys are enforced and set-null on user delete", () => {
    const db = fresh();
    migrate(db);
    expect(db.$client.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(() => db.insert(settings).values({ key: "k", value: "v", updatedBy: "ghost" }).run()).toThrow(/FOREIGN KEY/i);
    db.$client.exec("INSERT INTO user (id, name, email) VALUES ('u1', 'n', 'e@x.test')");
    db.insert(settings).values({ key: "k", value: "v", updatedBy: "u1" }).run();
    db.$client.exec("DELETE FROM user WHERE id = 'u1'");
    expect(db.$client.query("SELECT updated_by FROM settings").get()).toEqual({ updated_by: null });
  });
});

describe("connection", () => {
  test("file is created 0600 with WAL and a busy timeout", () => {
    const path = join(tmp(), "nested", "app.db");
    const db = fresh(path);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(db.$client.query("PRAGMA journal_mode").get()).toEqual({ journal_mode: "wal" });
    expect(db.$client.query("PRAGMA busy_timeout").get()).toEqual({ timeout: 5000 });
  });

  test("isDbInUse sees an open connection and a free file", () => {
    const path = join(tmp(), "app.db");
    const db = fresh(path);
    migrate(db);
    expect(isDbInUse(path)).toBe(true);
    db.$client.close();
    open.splice(open.indexOf(db), 1);
    expect(isDbInUse(path)).toBe(false);
  });
});

describe("backup and restore", () => {
  test("round trip preserves rows; restore keeps the previous file", () => {
    const dir = tmp();
    const path = join(dir, "app.db");
    const db = fresh(path);
    migrate(db);
    db.insert(settings).values({ key: "a", value: "1" }).run();
    const bak = join(dir, "bak.db");
    backupDb(path, bak);
    expect(statSync(bak).mode & 0o777).toBe(0o600);
    expect(() => backupDb(path, bak)).toThrow(/already exists/);

    db.insert(settings).values({ key: "b", value: "2" }).run();
    db.$client.close();
    open.splice(0);

    const { previous } = restoreDb(path, bak);
    const restored = new Database(path, { readonly: true });
    expect(restored.query("SELECT key FROM settings ORDER BY key").all()).toEqual([{ key: "a" }]);
    restored.close();
    const old = new Database(previous as string, { readonly: true });
    expect(old.query("SELECT key FROM settings ORDER BY key").all()).toEqual([{ key: "a" }, { key: "b" }]);
    old.close();
  });

  test("restore rejects a non-database file", async () => {
    const dir = tmp();
    const junk = join(dir, "junk.db");
    await Bun.write(junk, "not sqlite at all, just text padding".repeat(20));
    expect(() => restoreDb(join(dir, "app.db"), junk)).toThrow();
  });
});
