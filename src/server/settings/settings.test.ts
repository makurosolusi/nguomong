import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigRuntime } from "../config";
import { migrate, openDb, type AppDb } from "../db";
import { audit, listAudit } from "../audit";
import { DbSettingsStore, settingsView, SettingsError, unsetSetting, updateSetting } from ".";

let dir: string;
let db: AppDb;
let store: DbSettingsStore;
const ctx = { compiled: false, cwd: "/tmp", execDir: "/tmp", isTTY: false };
const actor = () => ({ db, ip: "127.0.0.1" });

async function boot(env: Record<string, string> = {}, flags = {}) {
  const rt = new ConfigRuntime({ flags, env, ctx });
  await rt.withSettings(store);
  return rt;
}
const refused = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as SettingsError);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ngm-settings-"));
  db = openDb(join(dir, "t.db"));
  migrate(db);
  store = new DbSettingsStore(db);
});
afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("updateSetting", () => {
  test("saves, reloads (visible via runtime.config) and audits", async () => {
    const rt = await boot();
    const r = await updateSetting(rt, store, "LOG_LEVEL", "debug", actor());
    expect(r).toEqual({ restartRequired: false });
    expect(rt.config.logLevel).toBe("debug");
    expect(store.get("LOG_LEVEL")).toBe("debug");
    const [row] = listAudit(db).items;
    expect(row).toMatchObject({ action: "settings.update", targetId: "LOG_LEVEL", data: { value: "debug" } });
  });

  test("returns restartRequired for restart-only keys", async () => {
    const rt = await boot();
    expect(await updateSetting(rt, store, "TTS_WORKERS", "3", actor())).toEqual({ restartRequired: true });
  });

  test("refuses an env-locked key and names the source", async () => {
    const rt = await boot({ LOG_LEVEL: "warn" });
    const err = await refused(updateSetting(rt, store, "LOG_LEVEL", "debug", actor()));
    expect(err?.code).toBe("locked");
    expect(err?.message).toContain("Set via environment");
    expect(err?.message).toContain("LOG_LEVEL");
    expect(store.get("LOG_LEVEL")).toBeUndefined();
    expect(listAudit(db).items).toHaveLength(0);
  });

  test("refuses a boot-scope key", async () => {
    const rt = await boot();
    expect((await refused(updateSetting(rt, store, "LOG_FORMAT", "json", actor())))?.code).toBe("boot");
  });

  test("rejects invalid values and unknown keys", async () => {
    const rt = await boot();
    expect((await refused(updateSetting(rt, store, "LOG_LEVEL", "loud", actor())))?.code).toBe("invalid");
    expect((await refused(updateSetting(rt, store, "NOPE", "x", actor())))?.code).toBe("unknown");
  });

  test("secrets are masked in the view and never stored in the audit log", async () => {
    const rt = await boot();
    await updateSetting(rt, store, "GOOGLE_CLIENT_SECRET", "s3cr3t-value", actor());
    const view = settingsView(rt).find((s) => s.env === "GOOGLE_CLIENT_SECRET");
    expect(view?.value).toBe("****");
    const raw = JSON.stringify(listAudit(db).items);
    expect(raw).not.toContain("s3cr3t-value");
    expect(listAudit(db).items[0]?.data).toEqual({ value: "(secret changed)" });
  });

  test("records updated_by and unset reverts to the default", async () => {
    const rt = await boot();
    db.$client.run("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u1','A','a@x.io',1,0,0)");
    await updateSetting(rt, store, "APP_NAME", "Hi", { db, userId: "u1" });
    expect(db.$client.query("SELECT updated_by FROM settings WHERE key='APP_NAME'").get()).toEqual({ updated_by: "u1" });
    await unsetSetting(rt, store, "APP_NAME", { db, userId: "u1" });
    expect(rt.config.appName).not.toBe("Hi");
    expect(listAudit(db, { action: "settings.unset" }).items).toHaveLength(1);
  });
});

describe("settingsView", () => {
  test("flags locked and boot keys as not editable", async () => {
    const rt = await boot({ PORT: "4000" });
    const view = settingsView(rt);
    const port = view.find((s) => s.env === "PORT");
    expect(port).toMatchObject({ editable: false, lockedBy: { kind: "env" } });
    expect(view.find((s) => s.env === "LOG_FORMAT")).toMatchObject({ editable: false, scope: "boot" });
    expect(view.find((s) => s.env === "LOG_LEVEL")).toMatchObject({ editable: true, lockedBy: null });
  });

  test("a DB value under an env lock is kept but ignored", async () => {
    store.set("LOG_LEVEL", "debug");
    const rt = await boot({ LOG_LEVEL: "warn" });
    expect(rt.config.logLevel).toBe("warn");
    expect(settingsView(rt).find((s) => s.env === "LOG_LEVEL")?.lockedBy).toMatchObject({ kind: "env" });
    expect(store.get("LOG_LEVEL")).toBe("debug");
  });
});

describe("audit log", () => {
  const put = (n: number, action: "user.ban" | "user.unban" = "user.ban") => {
    for (let i = 0; i < n; i++) audit(db, { action, targetId: String(i) });
  };

  test("keyset paging is stable across inserts and ends with a null cursor", () => {
    put(5);
    const p1 = listAudit(db, { limit: 2 });
    expect(p1.items.map((r) => r.targetId)).toEqual(["4", "3"]);
    put(3); // newer rows must not shift page 2
    const p2 = listAudit(db, { limit: 2, cursor: p1.nextCursor ?? undefined });
    expect(p2.items.map((r) => r.targetId)).toEqual(["2", "1"]);
    const p3 = listAudit(db, { limit: 2, cursor: p2.nextCursor ?? undefined });
    expect(p3.items.map((r) => r.targetId)).toEqual(["0"]);
    expect(p3.nextCursor).toBeNull();
  });

  test("filters by action and actor; limit is capped at 100", () => {
    db.$client.run("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u1','A','a@x.io',1,0,0)");
    put(2, "user.unban");
    audit(db, { action: "user.ban", actorUserId: "u1", data: { reason: "x" } });
    expect(listAudit(db, { action: "user.unban" }).items).toHaveLength(2);
    const mine = listAudit(db, { actorUserId: "u1" }).items;
    expect(mine).toHaveLength(1);
    expect(mine[0]?.data).toEqual({ reason: "x" });
    put(120);
    expect(listAudit(db, { limit: 1000 }).items).toHaveLength(100);
  });
});
