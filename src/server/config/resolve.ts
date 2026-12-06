import { basename, dirname, resolve } from "node:path";
import { parseArgs, type FlagSpec, type FlagValue } from "../cli/args";
import { CONFIG_DEFS } from "./defs";
import { readEnvFile } from "./envfile";
import { ConfigError, type AppConfig, type ConfigContext, type ConfigDef } from "./schema";

export type ConfigSourceKind = "flag" | "env" | "envfile" | "autoenv" | "db" | "default";
/** Where a value came from. `detail` is the flag, the file name as written, or "settings". */
export interface ConfigSource {
  kind: ConfigSourceKind;
  detail: string;
}
export type ConfigSources = Record<keyof AppConfig, ConfigSource>;
export interface ResolvedConfig {
  config: AppConfig;
  sources: ConfigSources;
  /** Non-fatal problems, e.g. a stored DB value that no longer validates (it is skipped). */
  warnings: string[];
}

/** One tier of the precedence chain; `get` returns the raw string for an env var name. */
interface Layer {
  kind: ConfigSourceKind;
  detail: string;
  get(def: ConfigDef): string | undefined;
}

const MODES = ["development", "production", "test"];
const flagName = (def: ConfigDef) => def.flags.find((f) => f.startsWith("--"));
const fileLayer = (kind: "envfile" | "autoenv", detail: string, vars: Map<string, string>): Layer => ({ kind, detail, get: (d) => vars.get(d.env) });

/** FlagSpecs for every config key plus `-e/--env` and `--no-env-file`. Spec `name` is the config key. */
export function configFlagSpecs(): FlagSpec[] {
  const keys: FlagSpec[] = CONFIG_DEFS.filter((d) => d.flags.length).map((d) => ({
    name: d.key,
    long: (flagName(d) as string).slice(2),
    short: d.flags.find((f) => /^-[^-]$/.test(f))?.slice(1),
    type: d.type === "boolean" ? "bool" : "string",
  }));
  return [
    ...keys,
    { name: "envFile", long: "env", short: "e", type: "string", repeatable: true },
    { name: "autoEnvFile", long: "env-file", type: "bool" },
  ];
}

export function detectContext(): ConfigContext {
  const exe = basename(process.execPath).toLowerCase().replace(/\.exe$/, "");
  return { compiled: exe !== "bun" && exe !== "node", cwd: process.cwd(), execDir: dirname(process.execPath), isTTY: Boolean(process.stdout.isTTY) };
}

const rawOf = (layers: Layer[], def: ConfigDef): { raw: string; layer: Layer } | undefined => {
  for (const layer of layers) {
    const raw = layer.get(def);
    if (raw !== undefined && raw !== "") return { raw, layer };
  }
  return undefined;
};

/**
 * Read env files and assemble every non-DB layer, highest first:
 * flag > process env > -e files (later wins) > .env.{mode}.local > .env.{mode} > .env.local > .env.
 * The mode picking the `.env.{mode}` files resolves from the layers above them.
 */
function buildLayers(flags: Record<string, FlagValue>, env: Record<string, string | undefined>, ctx: ConfigContext): Layer[] {
  const layers: Layer[] = [
    { kind: "flag", detail: "", get: (d) => (flags[d.key] === undefined || Array.isArray(flags[d.key]) ? undefined : String(flags[d.key])) },
    { kind: "env", detail: "env", get: (d) => env[d.env] },
  ];
  const explicit = Array.isArray(flags.envFile) ? flags.envFile : [];
  for (const path of [...explicit].reverse()) layers.push(fileLayer("envfile", path, readEnvFile(resolve(ctx.cwd, path), path, true) as Map<string, string>));
  if (flags.autoEnvFile === false) return layers;

  const auto = (name: string) => {
    const vars = readEnvFile(resolve(ctx.cwd, name), name, false);
    return vars ? [fileLayer("autoenv", name, vars)] : [];
  };
  layers.push(...auto(".env.local"), ...auto(".env"));
  const modeDef = CONFIG_DEFS.find((d) => d.key === "nodeEnv") as ConfigDef;
  const picked = rawOf(layers, modeDef)?.raw;
  const mode = picked && MODES.includes(picked) ? picked : (modeDef.default(ctx, {}) as string);
  // Mode files outrank .env/.env.local, so they go in front of them but behind explicit files.
  const at = layers.findIndex((l) => l.kind === "autoenv");
  layers.splice(at < 0 ? layers.length : at, 0, ...auto(`.env.${mode}.local`), ...auto(`.env.${mode}`));
  return layers;
}

export const describeSource = (s: ConfigSource) => (s.kind === "flag" ? `flag ${s.detail}` : s.kind === "db" ? "db settings" : s.detail);

function resolveLayers(layers: Layer[], ctx: ConfigContext, settings: Record<string, string> = {}): ResolvedConfig {
  const out: Record<string, unknown> = {};
  const sources = {} as Record<string, ConfigSource>;
  const errors: string[] = [];
  const warnings: string[] = [];
  const asConfig = () => out as Partial<AppConfig>;

  for (const def of CONFIG_DEFS) {
    const hit = rawOf(layers, def);
    let source: ConfigSource | undefined = hit && { kind: hit.layer.kind, detail: hit.layer.kind === "flag" ? (flagName(def) as string) : hit.layer.detail };
    let raw = hit?.raw;
    let ignored: string | undefined;
    if (raw === undefined && def.scope !== "boot" && settings[def.env]) {
      const stored = def.schema.safeParse(settings[def.env]);
      if (stored.success) {
        raw = settings[def.env];
        source = { kind: "db", detail: "settings" };
      } else ignored = `${def.env} from db settings is invalid (expected ${def.expect}); ignored`;
    }
    if (raw === undefined || !source) {
      if (ignored) warnings.push(ignored);
      sources[def.key] = { kind: "default", detail: "default" };
      out[def.key] = def.default(ctx, asConfig());
      continue;
    }
    const parsed = def.schema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${def.env}="${def.secret ? "****" : raw}" from ${describeSource(source)}: expected ${def.expect}`);
      continue;
    }
    sources[def.key] = source;
    out[def.key] = def.normalize ? def.normalize(parsed.data, ctx) : parsed.data;
  }
  if (!errors.length) errors.push(...crossChecks(out as unknown as AppConfig, sources as ConfigSources));
  if (errors.length) throw new ConfigError(errors.join("\n"));
  return { config: out as unknown as AppConfig, sources: sources as ConfigSources, warnings };
}

/** Rules that span several keys. */
function crossChecks(c: AppConfig, s: ConfigSources): string[] {
  if (c.claimMode !== "first-login" || (c.nodeEnv === "development" && !c.trustProxy)) return [];
  const why = c.nodeEnv !== "development" ? `NODE_ENV is "${c.nodeEnv}"` : "TRUST_PROXY=true";
  return [`CLAIM_MODE="first-login" from ${describeSource(s.claimMode)}: refused because ${why}; first-login needs development mode and TRUST_PROXY=false`];
}

/** Pre-read env files for a runtime that re-resolves later (`ConfigRuntime`). */
export function loadLayers(flags: Record<string, FlagValue>, env: Record<string, string | undefined>, ctx: ConfigContext): (settings?: Record<string, string>) => ResolvedConfig {
  const layers = buildLayers(flags, env, ctx);
  return (settings) => resolveLayers(layers, ctx, settings);
}

/** Resolve config from parsed flag values: flag > env > -e files > .env files > DB settings > default. Throws ConfigError listing every bad key. */
export function resolveConfig(
  flags: Record<string, FlagValue>,
  env: Record<string, string | undefined>,
  ctx: ConfigContext = detectContext(),
  settings?: Record<string, string>,
): ResolvedConfig {
  return loadLayers(flags, env, ctx)(settings);
}

/** Parse config flags out of argv (ignoring everything else), then resolve. */
export function loadConfig(
  argv: string[],
  env: Record<string, string | undefined>,
  ctx?: ConfigContext,
  settings?: Record<string, string>,
): ResolvedConfig {
  return resolveConfig(parseArgs(argv, configFlagSpecs(), { lenient: true }).values, env, ctx, settings);
}
