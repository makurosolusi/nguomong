import { basename, dirname } from "node:path";
import { parseArgs, type FlagSpec, type FlagValue } from "../cli/args";
import { CONFIG_DEFS, type AppConfig, type ConfigContext, type ConfigDef } from "./schema";

export { CONFIG_DEFS, DEFAULT_MODEL_BASE_URL, DEFAULT_VOICE_ALIASES, type AppConfig, type ConfigContext, type ConfigDef } from "./schema";
export { envExample, formatValue, maskSecret } from "./format";

export type ConfigSource = "flag" | "env" | "default";
export type ConfigSources = Record<keyof AppConfig, ConfigSource>;

/** Invalid configuration. Exit code 78 (EX_CONFIG). */
export class ConfigError extends Error {
  readonly exitCode = 78 as const;
}

const flagName = (def: ConfigDef) => def.flags.find((f) => f.startsWith("--")) as string;

/** FlagSpecs for every config key, so the CLI can merge them with its own. Spec `name` is the config key. */
export function configFlagSpecs(): FlagSpec[] {
  return CONFIG_DEFS.map((d) => ({
    name: d.key,
    long: flagName(d).slice(2),
    short: d.flags.find((f) => /^-[^-]$/.test(f))?.slice(1),
    type: d.type === "boolean" ? "bool" : "string",
  }));
}

export function detectContext(): ConfigContext {
  const exe = basename(process.execPath).toLowerCase().replace(/\.exe$/, "");
  return { compiled: exe !== "bun" && exe !== "node", cwd: process.cwd(), execDir: dirname(process.execPath), isTTY: Boolean(process.stdout.isTTY) };
}

/** Resolve config from already-parsed flag values (flag > env > default). Throws ConfigError listing every bad key. */
export function resolveConfig(
  flags: Record<string, FlagValue>,
  env: Record<string, string | undefined>,
  ctx: ConfigContext = detectContext(),
): { config: AppConfig; sources: ConfigSources } {
  const out: Record<string, unknown> = {};
  const sources = {} as Record<string, ConfigSource>;
  const errors: string[] = [];

  for (const def of CONFIG_DEFS) {
    const f = flags[def.key];
    const e = env[def.env];
    let raw: string | undefined;
    let from = "";
    if (f !== undefined && !Array.isArray(f)) {
      raw = String(f);
      from = `flag ${flagName(def)}`;
      sources[def.key] = "flag";
    } else if (e !== undefined && e !== "") {
      raw = e;
      from = "env";
      sources[def.key] = "env";
    }
    if (raw === undefined) {
      sources[def.key] = "default";
      out[def.key] = def.default(ctx, out as Partial<AppConfig>);
      continue;
    }
    const parsed = def.schema.safeParse(raw);
    if (!parsed.success) {
      const shown = def.secret ? "****" : raw;
      errors.push(`${def.env}="${shown}" from ${from}: expected ${def.expect}`);
      continue;
    }
    out[def.key] = def.normalize ? def.normalize(parsed.data, ctx) : parsed.data;
  }
  if (errors.length) throw new ConfigError(errors.join("\n"));
  return { config: out as unknown as AppConfig, sources: sources as ConfigSources };
}

/** Parse config flags out of argv (ignoring everything else), then resolve flag > env > default. */
export function loadConfig(
  argv: string[],
  env: Record<string, string | undefined>,
  ctx?: ConfigContext,
): { config: AppConfig; sources: ConfigSources } {
  return resolveConfig(parseArgs(argv, configFlagSpecs(), { lenient: true }).values, env, ctx);
}
