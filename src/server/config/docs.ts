import { CONFIG_DEFS } from "./defs";
import { defaultText } from "./format";

const cell = (s: string) => s.replaceAll("|", "\\|");

/** The "Configuration" section of `--docs`, generated from the schema. */
export function configDocsMarkdown(): string {
  const rows = CONFIG_DEFS.map((d) => {
    const flags = d.flags.length ? d.flags.map((f) => `\`${f}\``).join(", ") : "-";
    const notes = [d.secret ? "secret" : "", d.restartRequired ? "restart required" : "", d.scope === "boot" ? "not stored in the database" : ""].filter(Boolean).join(", ");
    return `| \`${d.env}\` | ${flags} | ${cell(d.expect)} | ${cell(defaultText(d))} | ${cell(d.description)}${notes ? ` (${notes})` : ""} |`;
  });
  return [
    "## Configuration",
    "",
    "Each setting comes from the first of these that defines it (highest first):",
    "",
    "1. Command-line flag",
    "2. Process environment",
    "3. Env files passed with `-e/--env <path>` (repeatable; a later file wins)",
    "4. Auto-loaded env files in the working directory: `.env`, `.env.local`, `.env.{mode}`, `.env.{mode}.local` (later wins; disable with `--no-env-file`)",
    "5. Settings saved in the database (`config set`, the setup wizard, `/dev/settings`)",
    "6. Built-in default",
    "",
    "Env file syntax: `KEY=VALUE`, optional `export ` prefix, `#` comments, empty values, single or double quotes (double quotes support `\\n \\r \\t \\\\ \\\"`). There is no `${VAR}` interpolation.",
    "An invalid value stops the server with exit code 78 and names its source, for example `PORT=\"abc\" from .env.local: expected integer 1-65535`.",
    "Secrets are masked in output; `config list --reveal` shows them.",
    "",
    "| Variable | Flag | Expected | Default | Description |",
    "|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}
