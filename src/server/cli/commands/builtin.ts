import {
  activeRuntime, CONFIG_DEFS, defaultText, describeSource, envExample, formatValue,
  type AppConfig, type ConfigDef, type ConfigSources, type SettingsStore,
} from "../../config";
import { suggest, UsageError, type FlagSpec } from "../args";
import { APP_NAME, APP_VERSION } from "../help";
import { addCommand, CliError, registerHandler, type CommandContext, type Io } from "../registry";

const EXIT_USAGE = 2;
const revealFlag: FlagSpec = { name: "reveal", long: "reveal", type: "bool" };
const revealHelp = ["--reveal  Show secret values instead of ****"];

type StoreProvider = (config: AppConfig) => SettingsStore | Promise<SettingsStore>;
let provider: StoreProvider | undefined;
/** Wiring entry point: how commands open the DB-backed settings store (T7). Without it `config set/unset` fail and list/get ignore the DB layer. */
export function setSettingsStoreProvider(p: StoreProvider | undefined): void {
  provider = p;
}

/** Config as the command should show it: with DB settings when a store is available. Closes the store afterwards. */
async function withEffective<T>(ctx: CommandContext, fn: (config: AppConfig, sources: ConfigSources) => T): Promise<T> {
  const rt = activeRuntime();
  if (!provider || !rt) return fn(ctx.config, ctx.sources);
  const store = await provider(ctx.config);
  try {
    await rt.withSettings(store);
    return fn(rt.config, rt.sources);
  } finally {
    await store.close?.();
  }
}

function findDef(name: string): ConfigDef {
  const n = name.toLowerCase();
  const def = CONFIG_DEFS.find((d) => d.env.toLowerCase() === n || d.key.toLowerCase() === n || d.flags.some((f) => f.replace(/^-+/, "") === n));
  if (def) return def;
  const hint = suggest(name.toUpperCase(), CONFIG_DEFS.map((d) => d.env));
  throw new UsageError(`unknown config key "${name}"${hint ? `. Did you mean ${hint}?` : ""}`);
}

const rowOf = (d: ConfigDef, config: AppConfig, sources: ConfigSources, reveal: boolean) => ({
  key: d.env,
  value: formatValue(d, config[d.key], reveal),
  source: sources[d.key],
  default: defaultText(d),
  secret: d.secret,
  restartRequired: d.restartRequired,
});

function printRows(rows: ReturnType<typeof rowOf>[], { json, io }: CommandContext): void {
  if (json) return io.out(JSON.stringify(rows, null, 2));
  const w = Math.max(...rows.map((r) => r.key.length));
  const v = Math.max(...rows.map((r) => r.value.length));
  for (const r of rows) io.out(`${r.key.padEnd(w)}  ${r.value.padEnd(v)}  ${describeSource(r.source).padEnd(14)}  default: ${r.default}`);
}

export function printVersion(json: boolean, io: Io): void {
  if (!json) return io.out(`${APP_NAME} ${APP_VERSION}`);
  io.out(JSON.stringify({ name: APP_NAME, version: APP_VERSION, bun: Bun.version, platform: process.platform, arch: process.arch }));
}

registerHandler(["env", "list"], (ctx) =>
  withEffective(ctx, (config, sources) => printRows(CONFIG_DEFS.map((d) => rowOf(d, config, sources, false)), ctx)),
);
registerHandler(["env", "example"], ({ io }) => io.out(envExample().trimEnd()));

addCommand(
  { path: ["config", "list"], summary: "Every setting with value and source (secrets masked)", flags: [revealFlag], flagHelp: revealHelp, examples: ["nguomong config list --reveal"] },
  (ctx) => withEffective(ctx, (config, sources) => printRows(CONFIG_DEFS.map((d) => rowOf(d, config, sources, ctx.flags.reveal === true)), ctx)),
);

addCommand(
  { path: ["config", "get"], summary: "Print one setting", usage: "<key>", minArgs: 1, maxArgs: 1, flags: [revealFlag], flagHelp: revealHelp, examples: ["nguomong config get PORT"] },
  (ctx) => {
    const def = findDef(ctx.args[0] as string);
    return withEffective(ctx, (config, sources) => {
      const row = rowOf(def, config, sources, ctx.flags.reveal === true);
      ctx.io.out(ctx.json ? JSON.stringify({ key: row.key, value: row.value, source: row.source }) : row.value);
    });
  },
);

addCommand(
  { path: ["config", "set"], summary: "Save a setting in the database", usage: "<key> <value>", minArgs: 2, maxArgs: 2, examples: ["nguomong config set LOG_LEVEL debug"] },
  async (ctx) => {
    const def = findDef(ctx.args[0] as string);
    const value = ctx.args[1] as string;
    if (def.scope === "boot") throw new CliError(`${def.env} is read before the database opens; set it with ${def.flags.at(-1) ?? "an environment variable"}, an env file or the environment`, EXIT_USAGE);
    if (!def.schema.safeParse(value).success) throw new CliError(`${def.env}="${def.secret ? "****" : value}": expected ${def.expect}`, EXIT_USAGE);
    const store = await openStore(ctx);
    try {
      await store.set(def.env, value);
    } finally {
      await store.close?.();
    }
    ctx.io.out(`saved ${def.env}`);
    const src = ctx.sources[def.key];
    if (src.kind !== "default" && src.kind !== "db") ctx.io.out(`note: ${def.env} is set by ${describeSource(src)}, so the saved value is ignored until that is removed`);
    else if (def.restartRequired) ctx.io.out("restart the server to apply");
  },
);

addCommand(
  { path: ["config", "unset"], summary: "Remove a saved setting", usage: "<key>", minArgs: 1, maxArgs: 1, examples: ["nguomong config unset LOG_LEVEL"] },
  async (ctx) => {
    const def = findDef(ctx.args[0] as string);
    const store = await openStore(ctx);
    try {
      await store.unset(def.env);
    } finally {
      await store.close?.();
    }
    ctx.io.out(`removed ${def.env}`);
  },
);

async function openStore(ctx: CommandContext): Promise<SettingsStore> {
  if (!provider) throw new CliError("the settings database is not available in this build", 1);
  return provider(ctx.config);
}
