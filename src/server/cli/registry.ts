import type { AppConfig, ConfigSources } from "../config";
import type { FlagSpec, FlagValue } from "./args";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  isTTY: boolean;
}

export interface CommandContext {
  /** Positional arguments after the command path. */
  args: string[];
  /** Parsed command-specific flags, keyed by FlagSpec.name. */
  flags: Record<string, FlagValue>;
  config: AppConfig;
  sources: ConfigSources;
  json: boolean;
  quiet: boolean;
  verbose: boolean;
  color: boolean;
  io: Io;
}

/** Return an exit code, or nothing for 0. Throw `CliError` for a specific code (e.g. 69 unavailable). */
export type CommandHandler = (ctx: CommandContext) => number | void | Promise<number | void>;

/** A handler failure with a chosen exit code. */
export class CliError extends Error {
  constructor(message: string, readonly exitCode: number = 1) {
    super(message);
  }
}

export interface CommandDef {
  /** Path, e.g. ["assets", "status"]. */
  path: string[];
  summary: string;
  /** Positional usage shown in help, e.g. "<dir>". */
  usage?: string;
  minArgs?: number;
  maxArgs?: number;
  flags?: FlagSpec[];
  /** Help text for `flags`, same order. */
  flagHelp?: string[];
  examples?: string[];
  /** Skip config resolution (version). */
  noConfig?: boolean;
}

const handlers = new Map<string, CommandHandler>();
const key = (path: string[]) => path.join(" ");

/** Wiring entry point: attach the implementation of a command, e.g. `registerHandler(["assets", "pull"], fn)`. */
export function registerHandler(path: string[], handler: CommandHandler): void {
  handlers.set(key(path), handler);
}

/** Wiring entry point for the default command. */
export function registerServe(handler: CommandHandler): void {
  registerHandler(["serve"], handler);
}

export function getHandler(path: string[]): CommandHandler | undefined {
  return handlers.get(key(path));
}

const outFlag: FlagSpec = { name: "out", long: "out", short: "o", type: "string" };
const voiceFlag: FlagSpec = { name: "voice", long: "voice", type: "string" };
const stepsFlag: FlagSpec = { name: "steps", long: "steps", type: "string" };
const langFlag: FlagSpec = { name: "lang", long: "lang", type: "string" };

/** Command table: Phase 1 commands below; later command files append theirs with `addCommand`. */
export const COMMANDS: CommandDef[] = [
  { path: ["serve"], summary: "Start the server (default command)", examples: ["nguomong serve -p 8080 -H 0.0.0.0"] },
  { path: ["assets", "status"], summary: "Show each required asset as present, missing or corrupt", examples: ["nguomong assets status --json"] },
  { path: ["assets", "pull"], summary: "Download missing assets in the foreground", examples: ["nguomong assets pull"] },
  {
    path: ["assets", "import"], summary: "Copy and verify assets from a local folder (offline install)", usage: "<dir>", minArgs: 1, maxArgs: 1,
    examples: ["nguomong assets import ~/.wibu/tts/model"],
  },
  { path: ["assets", "verify"], summary: "Rehash every asset", examples: ["nguomong assets verify"] },
  {
    path: ["tts", "say"], summary: "Synthesize text to a WAV file", usage: "<text>", minArgs: 1, maxArgs: 1,
    flags: [outFlag, voiceFlag, langFlag, stepsFlag], flagHelp: ["-o, --out <file>  Output file (default: out.wav)", "--voice <name>   Voice or alias", "--lang <code>    Language code", "--steps <n>      Diffusion steps (default: TTS_DEFAULT_STEPS)"],
    examples: ['nguomong tts say "Halo dunia" -o halo.wav --voice F1 --lang id'],
  },
  { path: ["env", "list"], summary: "Every supported variable with value, source and default (secrets masked)", examples: ["nguomong env list --json"] },
  { path: ["env", "example"], summary: "Print a .env.example generated from the schema", examples: ["nguomong env example > .env.example"] },
  { path: ["version"], summary: "Print the version", noConfig: true, examples: ["nguomong version --json"] },
];

/**
 * Self-registration for a command file: appends the spec to `COMMANDS` (help, parsing, completion) and attaches its handler.
 * Call at module top level; `cli/commands/index.ts` lists the files so they load. A duplicate path throws at load.
 */
export function addCommand(def: CommandDef, handler: CommandHandler): void {
  if (COMMANDS.some((c) => key(c.path) === key(def.path))) throw new Error(`command "${key(def.path)}" is already registered`);
  COMMANDS.push(def);
  registerHandler(def.path, handler);
}
