import { bindRuntime, ConfigError, ConfigRuntime, configFlagSpecs, type ConfigContext } from "../config";
import { parseArgs, suggest, UsageError, type FlagSpec } from "./args";
import { printVersion } from "./commands/builtin";
import { runDocs } from "./commands/docs";
import { colorEnabled } from "./color";
import { APP_NAME, commandHelp, groupHelp, rootHelp } from "./help";
import { CliError, COMMANDS, getHandler, type CommandDef, type Io } from "./registry";

export { registerHandler, registerServe, CliError, type CommandContext, type CommandHandler, type Io } from "./registry";
export { UsageError, parseArgs } from "./args";

const GLOBAL_SPECS: FlagSpec[] = [
  { name: "help", long: "help", short: "h", type: "bool" },
  { name: "version", long: "version", short: "v", type: "bool" },
  { name: "json", long: "json", type: "bool" },
  { name: "quiet", long: "quiet", short: "q", type: "bool" },
  { name: "verbose", long: "verbose", type: "bool" },
  { name: "color", long: "color", type: "bool" },
  { name: "docs", long: "docs", type: "bool" },
  { name: "yes", long: "yes", short: "y", type: "bool" },
];

const defaultIo: Io = {
  out: (t) => void process.stdout.write(`${t}\n`),
  err: (t) => void process.stderr.write(`${t}\n`),
  isTTY: Boolean(process.stdout.isTTY),
};

/** Longest registered command path that prefixes the positionals. */
function findCommand(positionals: string[]): CommandDef | undefined {
  return COMMANDS.filter((c) => c.path.every((p, i) => positionals[i] === p)).sort((a, b) => b.path.length - a.path.length)[0];
}

/**
 * Run the CLI and return the exit code (0 ok, 1 error, 2 usage, 69 unavailable, 78 config).
 * `ctx` overrides host facts (compiled, cwd, TTY) for tests.
 */
export async function runCli(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
  io: Io = defaultIo,
  ctx?: ConfigContext,
): Promise<number> {
  try {
    return await dispatch(argv, env, io, ctx);
  } catch (e) {
    if (e instanceof UsageError) io.err(`error: ${e.message}\nTry '${APP_NAME} --help'.`);
    else if (e instanceof ConfigError) io.err(`config error: ${e.message}`);
    else io.err(`error: ${e instanceof Error ? e.message : String(e)}`);
    return e instanceof CliError || e instanceof UsageError || e instanceof ConfigError ? e.exitCode : 1;
  }
}

async function dispatch(argv: string[], env: Record<string, string | undefined>, io: Io, ctx?: ConfigContext): Promise<number> {
  const commandSpecs = COMMANDS.flatMap((c) => c.flags ?? []);
  const specs = [...GLOBAL_SPECS, ...configFlagSpecs(), ...commandSpecs.filter((s, i) => commandSpecs.findIndex((x) => x.name === s.name) === i)];
  const { values, positionals } = parseArgs(argv, specs);
  const json = values.json === true;
  const color = colorEnabled(io.isTTY, env, values.color as boolean | undefined);

  if (values.version === true) {
    printVersion(json, io);
    return 0;
  }

  if (values.docs === true) {
    await runDocs({ io, config: new ConfigRuntime({ flags: values, env, ctx }).config }, values.open === true);
    return 0;
  }

  const cmd = findCommand(positionals);
  if (!cmd && positionals.length > 0) {
    const group = COMMANDS.find((c) => c.path.length > 1 && c.path[0] === positionals[0]);
    if (group && positionals.length === 1) {
      io.out(groupHelp(group.path[0] as string, color));
      return values.help === true ? 0 : 2;
    }
    const names = COMMANDS.map((c) => c.path.join(" "));
    const hint = suggest(positionals.slice(0, 2).join(" "), names) ?? suggest(positionals[0] as string, names.map((n) => n.split(" ")[0] as string));
    throw new UsageError(`unknown command "${positionals.join(" ")}"${hint ? `. Did you mean "${hint}"?` : ""}`);
  }
  if (values.help === true) {
    io.out(cmd ? commandHelp(cmd, color) : rootHelp(color));
    return 0;
  }

  const target = cmd ?? (COMMANDS.find((c) => c.path[0] === "serve") as CommandDef);
  const args = positionals.slice(cmd ? cmd.path.length : 0);
  const allowed = new Set([...GLOBAL_SPECS, ...configFlagSpecs(), ...(target.flags ?? [])].map((s) => s.name));
  const stray = Object.keys(values).find((k) => !allowed.has(k));
  if (stray) throw new UsageError(`--${specs.find((s) => s.name === stray)?.long} is not valid for "${target.path.join(" ")}"`);
  if (args.length < (target.minArgs ?? 0) || args.length > (target.maxArgs ?? 0)) {
    throw new UsageError(`"${target.path.join(" ")}" expects ${target.usage ?? "no arguments"}, got ${args.length} argument(s)`);
  }

  if (target.noConfig) {
    printVersion(json, io);
    return 0;
  }
  const handler = getHandler(target.path);
  if (!handler) throw new CliError(`command "${target.path.join(" ")}" is not available in this build`, 1);
  const runtime = new ConfigRuntime({ flags: values, env, ctx });
  bindRuntime(runtime);
  const { config, sources } = runtime;
  const result = await handler({
    args, flags: values, config, sources, json, io, color,
    quiet: values.quiet === true, verbose: values.verbose === true,
  });
  return result ?? 0;
}
