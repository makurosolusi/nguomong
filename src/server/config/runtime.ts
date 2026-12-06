import type { FlagValue } from "../cli/args";
import { loadLayers, detectContext, type ConfigSources, type ResolvedConfig } from "./resolve";
import type { AppConfig, ConfigContext } from "./schema";
import { CONFIG_DEFS } from "./defs";

type MaybePromise<T> = T | Promise<T>;

/** Persistent key/value settings (the DB layer). Keys are env var names such as `PORT`; values are raw strings. */
export interface SettingsStore {
  get(key: string): MaybePromise<string | undefined>;
  set(key: string, value: string): MaybePromise<void>;
  unset(key: string): MaybePromise<void>;
  all(): MaybePromise<Record<string, string>>;
  close?(): MaybePromise<void>;
}

/** In-memory store for tests and for callers without a database. */
export function memorySettingsStore(initial: Record<string, string> = {}): SettingsStore {
  const data = new Map(Object.entries(initial));
  return {
    get: (k) => data.get(k),
    set: (k, v) => void data.set(k, v),
    unset: (k) => void data.delete(k),
    all: () => Object.fromEntries(data),
  };
}

export interface ConfigChange {
  changed: (keyof AppConfig)[];
  /** The subset of `changed` that only takes effect after a restart. */
  restartRequired: (keyof AppConfig)[];
}
export type ConfigListener = (change: ConfigChange) => void;

/**
 * Boot in three steps: construct (resolves without the DB), open the DB yourself, then `withSettings(store)`.
 * After that `reload()` re-reads the store and reports what changed. Env files are read once, at construction.
 */
export class ConfigRuntime {
  private readonly resolver: (settings?: Record<string, string>) => ResolvedConfig;
  private current: ResolvedConfig;
  private store: SettingsStore | undefined;
  private readonly listeners = new Set<ConfigListener>();

  constructor(input: { flags: Record<string, FlagValue>; env: Record<string, string | undefined>; ctx?: ConfigContext }) {
    this.resolver = loadLayers(input.flags, input.env, input.ctx ?? detectContext());
    this.current = this.resolver();
  }

  get config(): AppConfig {
    return this.current.config;
  }
  get sources(): ConfigSources {
    return this.current.sources;
  }
  get warnings(): string[] {
    return this.current.warnings;
  }

  /** Attach the store and resolve again with its values. Does not emit: nothing is listening yet at boot. */
  async withSettings(store: SettingsStore): Promise<ConfigChange> {
    this.store = store;
    return this.apply(await store.all());
  }

  /** Re-read the store, resolve, and notify listeners of changed keys. */
  async reload(): Promise<ConfigChange> {
    if (!this.store) throw new Error("ConfigRuntime.reload() called before withSettings(store)");
    const change = this.apply(await this.store.all());
    if (change.changed.length) for (const fn of this.listeners) fn(change);
    return change;
  }

  onChange(fn: ConfigListener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private apply(settings: Record<string, string>): ConfigChange {
    const before = this.current.config;
    this.current = this.resolver(settings);
    const changed = CONFIG_DEFS.filter((d) => JSON.stringify(before[d.key]) !== JSON.stringify(this.current.config[d.key]));
    return { changed: changed.map((d) => d.key), restartRequired: changed.filter((d) => d.restartRequired).map((d) => d.key) };
  }
}

let active: ConfigRuntime | undefined;
/** Record the runtime of this process so command handlers (and `serve`) can reach it. The CLI dispatcher calls this. */
export const bindRuntime = (rt: ConfigRuntime): void => void (active = rt);
export const activeRuntime = (): ConfigRuntime | undefined => active;
