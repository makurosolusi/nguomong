import { audit } from "../audit";
import { CONFIG_DEFS, type SettingsStore } from "../config";
import { migrate, openDb } from "../db";
import { DbSettingsStore } from "../settings";

const SECRET_CHANGED = "(secret changed)";

/**
 * Store for `config set/unset/list`: opens the app DB (migrating it first, so a fresh data dir works),
 * records no user (`updated_by` null) and writes a `settings.update` / `settings.unset` audit row per change.
 */
export function cliSettingsStore(config: { dbPath: string }): SettingsStore {
  const db = openDb(config.dbPath);
  migrate(db);
  const store = new DbSettingsStore(db);
  return {
    get: (k) => store.get(k),
    all: () => store.all(),
    set(key, value) {
      store.set(key, value, null);
      const secret = CONFIG_DEFS.find((d) => d.env === key)?.secret ?? false;
      audit(db, { action: "settings.update", targetType: "setting", targetId: key, data: { value: secret ? SECRET_CHANGED : value } });
    },
    unset(key) {
      store.unset(key);
      audit(db, { action: "settings.unset", targetType: "setting", targetId: key });
    },
    close: () => db.$client.close(),
  };
}
