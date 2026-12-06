import { CONFIG_DEFS, formatValue, type ConfigDef, type ConfigRuntime, type ConfigSource, type ConfigSourceKind } from "../config";
import type { AppDb } from "../db";
import { audit } from "../audit";
import type { DbSettingsStore } from "./settings.store";

const LOCKING_KINDS: ConfigSourceKind[] = ["flag", "env", "envfile", "autoenv"];
const SECRET_CHANGED = "(secret changed)";

export type SettingsErrorCode = "unknown" | "boot" | "locked" | "invalid";
export class SettingsError extends Error {
  constructor(readonly code: SettingsErrorCode, message: string) {
    super(message);
  }
}

/** Who made the change; `db` receives the audit row. */
export interface SettingsActor {
  db: AppDb;
  userId?: string | null;
  ip?: string;
  userAgent?: string;
}

export interface SettingView {
  key: string;
  env: string;
  description: string;
  type: ConfigDef["type"];
  /** Effective value; "****" for secrets. */
  value: string;
  secret: boolean;
  source: ConfigSource;
  /** Set when a flag/env/env file fixes the value: any DB value is kept but ignored. */
  lockedBy: ConfigSource | null;
  restartRequired: boolean;
  /** False for boot-scope and locked keys. */
  editable: boolean;
  scope: "boot" | "runtime";
}

function findDef(name: string): ConfigDef {
  const n = name.toLowerCase();
  const def = CONFIG_DEFS.find((d) => d.env.toLowerCase() === n || d.key.toLowerCase() === n);
  if (!def) throw new SettingsError("unknown", `unknown setting "${name}"`);
  return def;
}

const where = (s: ConfigSource) => (s.kind === "flag" ? `flag ${s.detail}` : s.detail);

/** Throws unless the key may be written to the DB layer. */
function assertEditable(def: ConfigDef, runtime: ConfigRuntime): void {
  if (def.scope === "boot") throw new SettingsError("boot", `${def.env} is read before the database opens; set it with a flag, env file or environment variable`);
  const src = runtime.sources[def.key];
  if (LOCKING_KINDS.includes(src.kind)) throw new SettingsError("locked", `${def.env}: Set via environment (${where(src)}); remove it there to edit it here`);
}

/** Every setting as the /dev/settings page shows it. */
export function settingsView(runtime: ConfigRuntime): SettingView[] {
  return CONFIG_DEFS.map((d) => {
    const source = runtime.sources[d.key];
    const lockedBy = LOCKING_KINDS.includes(source.kind) ? source : null;
    return {
      key: d.key, env: d.env, description: d.description, type: d.type,
      value: formatValue(d, runtime.config[d.key]),
      secret: d.secret, source, lockedBy,
      restartRequired: d.restartRequired,
      editable: d.scope !== "boot" && !lockedBy,
      scope: d.scope ?? "runtime",
    };
  });
}

/** Validate, save, reload and audit one setting. Secret values never reach the audit log. */
export async function updateSetting(
  runtime: ConfigRuntime, store: DbSettingsStore, key: string, value: string, actor: SettingsActor,
): Promise<{ restartRequired: boolean }> {
  const def = findDef(key);
  assertEditable(def, runtime);
  if (!def.schema.safeParse(value).success) {
    throw new SettingsError("invalid", `${def.env}="${def.secret ? "****" : value}": expected ${def.expect}`);
  }
  store.set(def.env, value, actor.userId);
  const change = await runtime.reload();
  audit(actor.db, {
    action: "settings.update", actorUserId: actor.userId, targetType: "setting", targetId: def.env,
    ip: actor.ip, userAgent: actor.userAgent, data: { value: def.secret ? SECRET_CHANGED : value },
  });
  return { restartRequired: change.restartRequired.includes(def.key) };
}

/** Remove the DB value for a setting (it falls back to its default) and audit it. */
export async function unsetSetting(
  runtime: ConfigRuntime, store: DbSettingsStore, key: string, actor: SettingsActor,
): Promise<{ restartRequired: boolean }> {
  const def = findDef(key);
  assertEditable(def, runtime);
  store.unset(def.env);
  const change = await runtime.reload();
  audit(actor.db, {
    action: "settings.unset", actorUserId: actor.userId, targetType: "setting", targetId: def.env,
    ip: actor.ip, userAgent: actor.userAgent,
  });
  return { restartRequired: change.restartRequired.includes(def.key) };
}
