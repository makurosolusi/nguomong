import { CONFIG_DEFS, defaultText } from "../config";
import pkg from "../../../package.json";
import { COMMANDS, type CommandDef } from "./registry";

export const APP_NAME = pkg.name;
// package.json has no "version" yet (not owned by P1-03); falls back until the release task adds one.
export const APP_VERSION = (pkg as { version?: string }).version ?? "0.0.0";

export const GLOBAL_FLAG_HELP = [
  "-h, --help        Show help (also works after a command)",
  "-v, --version     Print the version (--json adds bun version and platform)",
  "--json            Machine-readable output",
  "-q, --quiet       Less output",
  "--verbose         More output",
  "-e, --env <path>  Load an env file (repeatable; a later file wins)",
  "--no-env-file     Do not auto-load .env, .env.local, .env.{mode}, .env.{mode}.local",
  "--no-color        Disable colors (also NO_COLOR; colors only on a TTY)",
  "--docs            Print the full documentation (Markdown) and exit",
  "-y, --yes         Answer confirmation prompts with yes",
];

const bold = (on: boolean, s: string) => (on ? `\x1b[1m${s}\x1b[22m` : s);

function configLines(): string[] {
  return CONFIG_DEFS.map((d) => {
    const flags = d.flags.length ? d.flags.join(", ") + (d.type === "boolean" ? ` (or --no-${d.flags.at(-1)?.slice(2)})` : " <v>") : "-";
    return `${flags.padEnd(34)} ${d.env.padEnd(24)} ${d.description} [default: ${defaultText(d)}]${d.secret ? " [secret]" : ""}`;
  });
}

export function rootHelp(color: boolean): string {
  const cmds = COMMANDS.map((c) => `  ${c.path.join(" ").padEnd(16)} ${c.summary}`);
  return [
    `${bold(color, `${APP_NAME} ${APP_VERSION}`)} - local OpenAI-compatible text-to-speech server`,
    "",
    bold(color, "Usage:") + `  ${APP_NAME} [command] [options]`,
    "",
    bold(color, "Commands:"),
    ...cmds,
    "",
    bold(color, "Global options:"),
    ...GLOBAL_FLAG_HELP.map((l) => `  ${l}`),
    "",
    bold(color, "Config options (flag > env > -e files > .env files > saved settings > default):"),
    ...configLines().map((l) => `  ${l}`),
    "",
    bold(color, "Examples:"),
    `  ${APP_NAME} -p 8080 -H 0.0.0.0`,
    `  HOST=0.0.0.0 PORT=3000 ${APP_NAME}`,
    `  ${APP_NAME} env example > .env.example`,
    `  ${APP_NAME} <command> --help`,
    "",
    "Exit codes: 0 ok, 1 error, 2 usage, 69 unavailable, 78 config",
  ].join("\n");
}

export function commandHelp(cmd: CommandDef, color: boolean): string {
  const name = cmd.path.join(" ");
  return [
    `${bold(color, "Usage:")}  ${APP_NAME} ${name}${cmd.usage ? ` ${cmd.usage}` : ""} [options]`,
    "",
    cmd.summary,
    ...(cmd.flagHelp ? ["", bold(color, "Options:"), ...cmd.flagHelp.map((l) => `  ${l}`)] : []),
    "",
    bold(color, "Global options:"),
    ...GLOBAL_FLAG_HELP.map((l) => `  ${l}`),
    "",
    `Config options (--port, --data-dir, ...) apply too; see \`${APP_NAME} --help\`.`,
    ...(cmd.examples?.length ? ["", bold(color, "Examples:"), ...cmd.examples.map((e) => `  ${e}`)] : []),
  ].join("\n");
}

/** Help for a group such as `assets` that has subcommands but no handler of its own. */
export function groupHelp(group: string, color: boolean): string {
  const subs = COMMANDS.filter((c) => c.path[0] === group && c.path.length > 1);
  return [
    `${bold(color, "Usage:")}  ${APP_NAME} ${group} <command> [options]`,
    "",
    bold(color, "Commands:"),
    ...subs.map((c) => `  ${c.path.join(" ").padEnd(16)} ${c.summary}`),
  ].join("\n");
}
