/** GNU-style argv parser (short/long flags, `=` values, `--no-x`, `--`, repeatable). No dependencies. */

export interface FlagSpec {
  /** Result key in `ParsedArgs.values`. */
  name: string;
  /** Long flag without dashes, e.g. "port". */
  long: string;
  /** Optional single-letter alias, e.g. "p". */
  short?: string;
  type: "bool" | "string";
  /** String flags only: collect every occurrence into a string[]. */
  repeatable?: boolean;
}

export type FlagValue = boolean | string | string[];

export interface ParsedArgs {
  values: Record<string, FlagValue>;
  positionals: string[];
}

/** Bad command line. Exit code 2. */
export class UsageError extends Error {
  readonly exitCode = 2 as const;
}

export function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, sub);
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Closest candidate within a small edit distance (or sharing a prefix), else undefined. */
export function suggest(input: string, candidates: string[]): string | undefined {
  let best: { c: string; d: number } | undefined;
  for (const c of candidates) {
    const d = c.startsWith(input) || input.startsWith(c) ? 1 : levenshtein(input, c);
    if (d <= Math.max(2, Math.floor(input.length / 3)) && (!best || d < best.d)) best = { c, d };
  }
  return best?.c;
}

const TRUE = new Set(["true", "1", "yes", "on"]);
const FALSE = new Set(["false", "0", "no", "off"]);

function boolValue(flag: string, raw: string): boolean {
  const v = raw.toLowerCase();
  if (TRUE.has(v)) return true;
  if (FALSE.has(v)) return false;
  throw new UsageError(`--${flag} expects true or false, got "${raw}"`);
}

export interface ParseOptions {
  /** Skip unknown flags instead of failing (used by loadConfig, which only knows config flags). */
  lenient?: boolean;
}

export function parseArgs(argv: string[], specs: FlagSpec[], opts: ParseOptions = {}): ParsedArgs {
  const byLong = new Map(specs.map((s) => [s.long, s]));
  const byShort = new Map(specs.filter((s) => s.short).map((s) => [s.short as string, s]));
  const values: Record<string, FlagValue> = {};
  const positionals: string[] = [];

  const set = (spec: FlagSpec, v: boolean | string) => {
    if (spec.repeatable) {
      const cur = values[spec.name];
      values[spec.name] = [...(Array.isArray(cur) ? cur : []), String(v)];
    } else values[spec.name] = v;
  };
  const unknown = (shown: string, pool: string[], prefix: string) => {
    if (opts.lenient) return;
    const hint = suggest(shown, pool);
    throw new UsageError(`unknown flag ${prefix}${shown}${hint ? `. Did you mean ${prefix}${hint}?` : ""}`);
  };

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i] as string;
    if (tok === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      const name = tok.slice(2, eq < 0 ? undefined : eq);
      const inline = eq < 0 ? undefined : tok.slice(eq + 1);
      const negated = !byLong.has(name) && name.startsWith("no-") && byLong.get(name.slice(3))?.type === "bool";
      const spec = byLong.get(negated ? name.slice(3) : name);
      if (!spec) {
        unknown(name, [...byLong.keys()], "--");
        continue;
      }
      if (spec.type === "bool") {
        if (negated && inline !== undefined) throw new UsageError(`--${name} does not take a value`);
        set(spec, negated ? false : inline === undefined ? true : boolValue(name, inline));
      } else {
        const val = inline ?? argv[++i];
        if (val === undefined) throw new UsageError(`--${name} requires a value`);
        set(spec, val);
      }
    } else if (tok.length > 1 && tok.startsWith("-")) {
      for (let k = 1; k < tok.length; k++) {
        const ch = tok[k] as string;
        const spec = byShort.get(ch);
        if (!spec) {
          unknown(ch, [...byShort.keys()], "-");
          continue;
        }
        if (spec.type === "bool") {
          set(spec, true);
          continue;
        }
        const rest = tok.slice(k + 1).replace(/^=/, "");
        const val = rest !== "" ? rest : argv[++i];
        if (val === undefined) throw new UsageError(`-${ch} requires a value`);
        set(spec, val);
        break;
      }
    } else positionals.push(tok);
  }
  return { values, positionals };
}
