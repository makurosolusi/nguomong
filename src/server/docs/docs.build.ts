import { configDocsMarkdown } from "../config";
import { APP_NAME, APP_VERSION, GLOBAL_FLAG_HELP } from "../cli/help";
import { COMMANDS } from "../cli/registry";
import { DOC_PAGES } from "./docs.bundle";

/** "-h, --help        Show help" -> "- `-h, --help`: Show help". */
const bullet = (l: string) => `- \`${l.replace(/\s{2,}/, "`: ")}`;

/** "## Command-line reference", generated from the command table so it cannot drift. */
export function cliDocsMarkdown(): string {
  const cmds = COMMANDS.map((c) =>
    [
      `### \`${APP_NAME} ${c.path.join(" ")}${c.usage ? ` ${c.usage}` : ""}\``,
      "",
      c.summary,
      ...(c.flagHelp?.length ? ["", ...c.flagHelp.map(bullet)] : []),
      ...(c.examples?.length ? ["", "```sh", ...c.examples, "```"] : []),
    ].join("\n"),
  );
  return [
    "## Command-line reference",
    "",
    "Exit codes: 0 ok, 1 error, 2 usage, 69 unavailable (for example a busy port), 78 config.",
    "",
    "### Global options",
    "",
    ...GLOBAL_FLAG_HELP.map(bullet),
    "- `--docs`: print this documentation",
    "",
    ...cmds.flatMap((c) => [c, ""]),
  ].join("\n");
}

/** The whole documentation as one Markdown string: hand-written pages, generated configuration and CLI reference. */
export function docsMarkdown(): string {
  return [
    `# ${APP_NAME} ${APP_VERSION} documentation`,
    "",
    ...Object.values(DOC_PAGES).flatMap((p) => [p.trim(), "", "---", ""]),
    configDocsMarkdown(),
    "",
    cliDocsMarkdown(),
  ].join("\n");
}
