// Strips markup that must not be spoken: markdown, HTML, URLs, code, emoji.
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}‍️⃣]/gu;
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"')\]]*[^\s<>"')\].,;:!?]/gi;
const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"' };

const HR = /^\s*([-*_]\s*){3,}$/;
const SETEXT = /^\s*=+\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Handles one line; returns null to drop it. Block lines (heading/list/table) get a closing period. */
function cleanLine(line: string): string | null {
  if (HR.test(line) || SETEXT.test(line) || (line.includes("|") && TABLE_SEP.test(line))) return null;
  let block = false;
  let s = line;
  const strip = (re: RegExp): void => {
    if (re.test(s)) {
      s = s.replace(re, "");
      block = true;
    }
  };
  strip(/^\s{0,3}#{1,6}\s+/);
  strip(/^\s*>+\s?/);
  strip(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/);
  strip(/^\s*\d+[.)]\s+/);
  if ((s.trim().startsWith("|") || (s.match(/\|/g)?.length ?? 0) >= 2)) {
    s = s.trim().replace(/^\||\|$/g, "").replace(/\s*\|\s*/g, ", ");
    block = true;
  }
  s = s.trim();
  if (block && !s) return null;
  return block && !/[.!?…:;,]$/.test(s) ? `${s}.` : s;
}

/** Removes markdown, HTML, URLs, code and emoji; collapses whitespace but keeps paragraph breaks ("\n\n"). */
export function cleanText(input: string): string {
  const flat = input
    .replace(/\r\n?/g, "\n")
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)\n?/g, "")
    .replace(/`[^`\n]*`/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/&(nbsp|amp|lt|gt|quot);/g, (_m, e: string) => ENTITIES[e] ?? "")
    .replace(URL_RE, "");
  return flat
    .split("\n")
    .map(cleanLine)
    .filter((l): l is string => l !== null)
    .join("\n")
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/~~(?=\S)([^~]*?\S)~~/g, "$1")
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, "$1")
    .replace(/(?<![\w_])_(?=\S)([^_\n]*?\S)_(?![\w_])/g, "$1")
    .replace(/\*+/g, "")
    .replace(EMOJI, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/(?<!\n)\n(?!\n)/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}
