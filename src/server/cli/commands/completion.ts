import { configFlagSpecs } from "../../config";
import { UsageError } from "../args";
import { APP_NAME, GLOBAL_FLAG_HELP } from "../help";
import { addCommand, COMMANDS } from "../registry";

export const SHELLS = ["bash", "zsh", "fish", "powershell"] as const;
export type Shell = (typeof SHELLS)[number];

interface Model {
  /** First words with their summary. */
  top: { name: string; summary: string }[];
  /** Second words per group, e.g. assets -> [status, pull]. */
  subs: Record<string, string[]>;
  /** Long flags without dashes (booleans also list their `no-` form). */
  longs: string[];
  shorts: string[];
}

function model(): Model {
  const top: Model["top"] = [];
  const subs: Model["subs"] = {};
  for (const c of COMMANDS) {
    const [first, second] = c.path as [string, string?];
    if (!top.some((t) => t.name === first)) top.push({ name: first, summary: c.path.length === 1 ? c.summary : `${first} commands` });
    if (second) (subs[first] ??= []).push(second);
  }
  subs.completion = [...SHELLS];
  const longs = new Set(["docs", "open", "yes"]);
  const shorts = new Set(["y"]);
  for (const l of GLOBAL_FLAG_HELP) {
    for (const m of l.matchAll(/--([a-z-]+)/g)) longs.add(m[1] as string);
    for (const m of l.matchAll(/(?:^|\s)-([a-z]),/g)) shorts.add(m[1] as string);
  }
  for (const s of [...configFlagSpecs(), ...COMMANDS.flatMap((c) => c.flags ?? [])]) {
    longs.add(s.long);
    if (s.type === "bool") longs.add(`no-${s.long}`);
    if (s.short) shorts.add(s.short);
  }
  return { top, subs, longs: [...longs].sort(), shorts: [...shorts].sort() };
}

const sh = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
const ps = (s: string) => `'${s.replaceAll("'", "''")}'`;

function bash(m: Model): string {
  const flags = [...m.longs.map((l) => `--${l}`), ...m.shorts.map((s) => `-${s}`)].join(" ");
  const cases = Object.entries(m.subs).map(([g, s]) => `    ${g}) COMPREPLY=($(compgen -W ${sh(s.join(" "))} -- "$cur")) ;;`);
  return [
    `# bash completion for ${APP_NAME}. Install: ${APP_NAME} completion bash > /etc/bash_completion.d/${APP_NAME}  (or: source <(${APP_NAME} completion bash))`,
    "_nguomong() {",
    '  local cur="${COMP_WORDS[COMP_CWORD]}"',
    "  COMPREPLY=()",
    `  if [[ $cur == -* ]]; then COMPREPLY=($(compgen -W ${sh(flags)} -- "$cur")); return; fi`,
    `  if [[ $COMP_CWORD -eq 1 ]]; then COMPREPLY=($(compgen -W ${sh(m.top.map((t) => t.name).join(" "))} -- "$cur")); return; fi`,
    '  if [[ $COMP_CWORD -eq 2 ]]; then',
    '    case "${COMP_WORDS[1]}" in',
    ...cases,
    "    esac",
    "  fi",
    "}",
    `complete -F _nguomong ${APP_NAME}`,
  ].join("\n");
}

function zsh(m: Model): string {
  const flags = [...m.longs.map((l) => `--${l}`), ...m.shorts.map((s) => `-${s}`)];
  const esc = (s: string) => s.replaceAll(":", "\\:").replaceAll("'", "'\\''");
  const cases = Object.entries(m.subs).map(([g, s]) => `    ${g}) compadd ${s.join(" ")} ;;`);
  return [
    `#compdef ${APP_NAME}`,
    `# zsh completion for ${APP_NAME}. Install: ${APP_NAME} completion zsh > "\${fpath[1]}/_${APP_NAME}"`,
    "_nguomong() {",
    "  local -a cmds flags",
    `  cmds=(${m.top.map((t) => `'${esc(t.name)}:${esc(t.summary)}'`).join(" ")})`,
    `  flags=(${flags.map(sh).join(" ")})`,
    "  if [[ $words[CURRENT] == -* ]]; then compadd -a flags; return; fi",
    "  if (( CURRENT == 2 )); then _describe 'command' cmds; return; fi",
    "  if (( CURRENT == 3 )); then",
    '    case "$words[2]" in',
    ...cases,
    "    esac",
    "  fi",
    "}",
    `_nguomong "$@"`,
  ].join("\n");
}

function fish(m: Model): string {
  const q = (s: string) => `'${s.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
  const lines = [`# fish completion for ${APP_NAME}. Install: ${APP_NAME} completion fish > ~/.config/fish/completions/${APP_NAME}.fish`];
  for (const t of m.top) lines.push(`complete -c ${APP_NAME} -f -n '__fish_use_subcommand' -a ${t.name} -d ${q(t.summary)}`);
  for (const [g, s] of Object.entries(m.subs)) {
    lines.push(`complete -c ${APP_NAME} -f -n '__fish_seen_subcommand_from ${g}' -a ${q(s.join(" "))}`);
  }
  for (const l of m.longs) lines.push(`complete -c ${APP_NAME} -l ${l}`);
  for (const s of m.shorts) lines.push(`complete -c ${APP_NAME} -s ${s}`);
  return lines.join("\n");
}

function powershell(m: Model): string {
  const flags = [...m.longs.map((l) => `--${l}`), ...m.shorts.map((s) => `-${s}`)];
  const subs = Object.entries(m.subs).map(([g, s]) => `    ${ps(g)} = @(${s.map(ps).join(", ")})`);
  return [
    `# PowerShell completion for ${APP_NAME}. Install: ${APP_NAME} completion powershell | Out-String | Invoke-Expression  (add to $PROFILE)`,
    `Register-ArgumentCompleter -Native -CommandName ${APP_NAME} -ScriptBlock {`,
    "  param($wordToComplete, $commandAst, $cursorPosition)",
    `  $top = @(${m.top.map((t) => ps(t.name)).join(", ")})`,
    "  $subs = @{",
    ...subs,
    "  }",
    `  $flags = @(${flags.map(ps).join(", ")})`,
    "  $words = @($commandAst.CommandElements | ForEach-Object { $_.ToString() })",
    "  $pos = $words.Count - $(if ($wordToComplete -eq '') { 0 } else { 1 })",
    "  $pool = if ($wordToComplete -like '-*') { $flags } elseif ($pos -le 1) { $top } elseif ($pos -eq 2 -and $subs.ContainsKey($words[1])) { $subs[$words[1]] } else { @() }",
    "  $pool | Where-Object { $_ -like \"$wordToComplete*\" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }",
    "}",
  ].join("\n");
}

/** Completion script for `shell`, generated from the live command table and config flags. */
export function completionScript(shell: Shell): string {
  const m = model();
  return { bash, zsh, fish, powershell }[shell](m);
}

addCommand(
  {
    path: ["completion"], summary: "Print a shell completion script", usage: "<bash|zsh|fish|powershell>", minArgs: 1, maxArgs: 1,
    examples: ["source <(nguomong completion bash)", "nguomong completion fish > ~/.config/fish/completions/nguomong.fish"],
  },
  ({ args, io }) => {
    const shell = args[0] as string;
    if (!(SHELLS as readonly string[]).includes(shell)) throw new UsageError(`unknown shell "${shell}" (expected ${SHELLS.join(", ")})`);
    io.out(completionScript(shell as Shell));
  },
);
