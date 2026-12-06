import type { ConfigSources } from "../config";
import { bold, cyan, dim, stripAnsi, yellow } from "./color";

export interface BannerInput {
  name: string;
  version: string;
  mode: string;
  urls: string[];
  dataDir: string;
  dbPath: string;
  /** Resolved config sources; summarised as "3 env, 2 .env.local, ..." (values never shown). */
  sources?: ConfigSources;
  /** One-line asset state, e.g. "ready" or "downloading 40%". */
  assets?: string;
  /** Present while setup is pending. The token is shown in full on purpose: it is the way in. */
  setup?: { token: string; claimUrl?: string; tokenFile?: string };
  warnings?: string[];
  color?: boolean;
}

/** "2 flag, 5 default, 1 .env.local": how many settings came from each place. */
export function summarizeSources(sources: ConfigSources): string {
  const counts = new Map<string, number>();
  for (const s of Object.values(sources)) {
    const label = s.kind === "db" ? "db settings" : s.kind === "envfile" || s.kind === "autoenv" ? s.detail : s.kind;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${n} ${k}`).join(", ");
}

function box(lines: string[], color: boolean): string[] {
  const w = Math.max(...lines.map((l) => stripAnsi(l).length));
  const edge = `+${"-".repeat(w + 2)}+`;
  return [edge, ...lines.map((l) => `| ${l}${" ".repeat(w - stripAnsi(l).length)} |`), edge].map((l) => cyan(color, l));
}

/** The startup banner as text. Pure: the caller prints it (logger or stderr). */
export function renderBanner(b: BannerInput): string {
  const c = b.color ?? false;
  const row = (k: string, v: string) => `  ${dim(c, k.padEnd(8))} ${v}`;
  const out = [
    `${bold(c, `${b.name} ${b.version}`)} (${b.mode})`,
    ...b.urls.map((u, i) => row(i === 0 ? "url" : "", u)),
    row("data", b.dataDir),
    row("db", b.dbPath),
    ...(b.sources ? [row("config", summarizeSources(b.sources))] : []),
    ...(b.assets ? [row("assets", b.assets)] : []),
  ];
  if (b.setup) {
    const s = b.setup;
    out.push("", ...box([
      bold(c, "This instance is not claimed yet"),
      ...(s.claimUrl ? [`Claim it: ${s.claimUrl}`] : []),
      `Setup token: ${bold(c, s.token)}`,
      ...(s.tokenFile ? [`Also in: ${s.tokenFile}`] : []),
      `Or run: ${b.name} setup-token`,
      "No shell access? Set SETUP_ADMIN_EMAIL and SETUP_ADMIN_PASSWORD (or SETUP_TOKEN) and restart.",
    ], c));
  }
  for (const w of b.warnings ?? []) out.push(yellow(c, `warning: ${w}`));
  return out.join("\n");
}
