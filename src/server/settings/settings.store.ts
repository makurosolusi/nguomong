import { eq } from "drizzle-orm";
import type { SettingsStore } from "../config";
import type { AppDb } from "../db";
import { settings } from "../db/schema";

/** Settings layer persisted in the `settings` table, keyed by env var name. */
export class DbSettingsStore implements SettingsStore {
  constructor(private readonly db: AppDb) {}

  get(key: string): string | undefined {
    return this.db.select({ v: settings.value }).from(settings).where(eq(settings.key, key)).get()?.v;
  }
  set(key: string, value: string, updatedBy?: string | null): void {
    const row = { value, updatedAt: new Date(), updatedBy: updatedBy ?? null };
    this.db.insert(settings).values({ key, ...row }).onConflictDoUpdate({ target: settings.key, set: row }).run();
  }
  unset(key: string): void {
    this.db.delete(settings).where(eq(settings.key, key)).run();
  }
  all(): Record<string, string> {
    return Object.fromEntries(this.db.select().from(settings).all().map((r) => [r.key, r.value]));
  }
}

/** For `setSettingsStoreProvider`: opens the DB at the configured path; `close()` closes that connection. */
export function dbSettingsStoreProvider(open: (dbPath: string) => AppDb): (config: { dbPath: string }) => SettingsStore {
  return (config) => {
    const db = open(config.dbPath);
    return Object.assign(new DbSettingsStore(db), { close: () => db.$client.close() });
  };
}
