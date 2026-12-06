// Helpers shared by the per-language normalizers.
export interface NumberWords {
  int(digits: string): string;
  digit(d: string): string;
  point: string;
  minus: string;
}

/** Reads a number: integer part (digit-by-digit when it has leading zeros), optional fraction digit-by-digit. */
export function numberWords(nw: NumberWords, intPart: string, frac?: string, negative = false): string {
  const head = intPart.length > 1 && intPart.startsWith("0") ? [...intPart].map(nw.digit).join(" ") : nw.int(intPart);
  const tail = frac ? ` ${nw.point} ${[...frac].map(nw.digit).join(" ")}` : "";
  return (negative ? `${nw.minus} ` : "") + head + tail;
}

/** Capitalises `repl` when `src` starts with an uppercase letter. */
export function matchCase(src: string, repl: string): string {
  return /^\p{Lu}/u.test(src) ? repl.charAt(0).toUpperCase() + repl.slice(1) : repl;
}

export interface Abbr {
  /** Literal text to find, e.g. "dr." (matched case-insensitively, not inside a word). */
  k: string;
  v: string;
  /** Can end a sentence: the dot is kept when an uppercase word or the end of text follows. */
  end?: boolean;
  /** Regex source that must follow (lookahead), e.g. a digit for "no.". */
  before?: string;
  /** Replacement used instead of `v` when the following text matches `alt.when`. */
  alt?: { when: string; v: string };
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Expands abbreviations from a table. */
export function applyAbbreviations(text: string, table: Abbr[]): string {
  let out = text;
  for (const a of table) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}.])${escapeRe(a.k)}(?![\\p{L}\\p{N}])${a.before ? `(?=${a.before})` : ""}`, "giu");
    out = out.replace(re, (m, offset: number, whole: string) => {
      const rest = whole.slice(offset + m.length);
      const alt = a.alt && new RegExp(`^(?:${a.alt.when})`, "u").test(rest);
      const dot = !alt && a.end && /^(?:\s+\p{Lu}|\s*$)/u.test(rest) ? "." : "";
      return matchCase(m, alt && a.alt ? a.alt.v : a.v) + dot;
    });
  }
  return out;
}

/** Units that follow a number: "5 km" -> "5 kilometer". `plural` appends "s" unless the number is exactly 1. */
export function applyUnits(text: string, units: Record<string, string>, plural: boolean): string {
  const re = new RegExp(`(\\d[\\d.,]*)\\s*(${Object.keys(units).join("|")})(?![\\p{L}])`, "giu");
  return text.replace(re, (_m, n: string, u: string) => {
    const name = units[u.toLowerCase()] ?? u;
    return `${n} ${name}${plural && n !== "1" ? "s" : ""}`;
  });
}
