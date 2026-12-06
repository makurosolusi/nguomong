import type { AppConfig } from "../../config";
import { docsMarkdown } from "../../docs";
import type { FlagSpec } from "../args";
import { addCommand, CliError, type CommandContext } from "../registry";

const API_DOCS_PATH = "/api/docs";
const EXIT_UNAVAILABLE = 69;
const openFlag: FlagSpec = { name: "open", long: "open", type: "bool" };

/** Where the interactive API docs live: BASE_URL when set, else the local listen address. */
export function apiDocsUrl(config: Pick<AppConfig, "baseUrl" | "host" | "port">): string {
  const host = config.host === "0.0.0.0" || config.host === "::" ? "localhost" : config.host;
  return `${(config.baseUrl ?? `http://${host}:${config.port}`).replace(/\/+$/, "")}${API_DOCS_PATH}`;
}

/** Argv for the platform's "open this URL" command. */
export function openCommand(url: string, platform: string = process.platform): string[] {
  if (platform === "darwin") return ["open", url];
  if (platform === "win32") return ["cmd", "/c", "start", "", url];
  return ["xdg-open", url];
}

/** `docs` and the global `--docs`: print the embedded Markdown (plain, pipe-friendly) or, with `--open`, open the API docs. */
export async function runDocs(ctx: Pick<CommandContext, "io" | "config">, open: boolean): Promise<void> {
  if (!open) return ctx.io.out(docsMarkdown());
  const url = apiDocsUrl(ctx.config);
  const cmd = openCommand(url);
  try {
    const proc = Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" });
    if ((await proc.exited) !== 0) throw new Error(`${cmd[0]} exited with ${proc.exitCode}`);
  } catch (cause) {
    throw new CliError(`could not open a browser (${cause instanceof Error ? cause.message : String(cause)}); open ${url} yourself`, EXIT_UNAVAILABLE);
  }
  ctx.io.out(`opened ${url}`);
}

addCommand(
  {
    path: ["docs"], summary: "Print the full documentation (Markdown), or open the API docs in a browser",
    flags: [openFlag], flagHelp: ["--open  Open BASE_URL/api/docs instead of printing"], examples: ["nguomong docs | less", "nguomong docs --open"],
  },
  (ctx) => runDocs(ctx, ctx.flags.open === true),
);
