export interface ChunkInfo {
  text: string;
  /** Seconds into the stream at which this chunk's audio starts. */
  startSec: number;
  /** Server-provided span of the original input (UTF-16, end exclusive); preferred over text matching when present. */
  charStart?: number;
  charEnd?: number;
}
export interface TextRange {
  from: number;
  to: number;
}

const LOOKAHEAD_WORDS = 8;

interface Word {
  text: string;
  from: number;
  to: number;
}

const wordsOf = (s: string): Word[] => Array.from(s.matchAll(/\p{L}+/gu), (m) => ({ text: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }));

/**
 * The server speaks normalized text ("15.000" becomes "lima belas ribu"), so a chunk is rarely a substring of the input.
 * Aligns it through the words normalization left alone, in order, tolerating a few inserted words between matches.
 */
function alignByWords(input: string, inputWords: Word[], chunkText: string, cursor: number): TextRange | null {
  const start = inputWords.findIndex((w) => w.from >= cursor);
  if (start < 0) return null;
  let next = start;
  let first = -1;
  let last = -1;
  for (const w of wordsOf(chunkText)) {
    const hit = inputWords.slice(next, next + LOOKAHEAD_WORDS).findIndex((x) => x.text === w.text);
    if (hit < 0) continue;
    if (first < 0) first = next + hit;
    last = next + hit;
    next = last + 1;
  }
  if (first < 0) return null;
  const end = (inputWords[last] as Word).to;
  // A chunk that ends on punctuation also owns the digits and symbols up to the next word; otherwise only trailing punctuation.
  const trail = /[.!?…;:,]\s*$/.test(chunkText) ? /^[^\p{L}]*/u : /^[^\p{L}\p{N}\s]*/u;
  let to = end + (trail.exec(input.slice(end))?.[0].length ?? 0);
  while (to > end && /\s/.test(input.charAt(to - 1))) to--;
  const from = first === start ? cursor : (inputWords[first] as Word).from;
  return { from: Math.min(from + (/^\s*/.exec(input.slice(from))?.[0].length ?? 0), to), to };
}

/** The server's span for a chunk, trimmed of edge whitespace, or null when absent or outside `input`. */
function serverRange(input: string, c: ChunkInfo): TextRange | null {
  if (c.charStart === undefined || c.charEnd === undefined) return null;
  let from = c.charStart;
  let to = c.charEnd;
  if (!(from >= 0 && to <= input.length && from <= to)) return null;
  while (from < to && /\s/.test(input.charAt(from))) from++;
  while (to > from && /\s/.test(input.charAt(to - 1))) to--;
  return { from, to };
}

/** Maps each spoken chunk to a character range of the input: server offsets, else exact text, else word alignment, else proportional. */
export function locateSegments(input: string, chunks: ChunkInfo[]): TextRange[] {
  const totalSpoken = chunks.reduce((n, c) => n + c.text.length, 0) || 1;
  const inputWords = wordsOf(input);
  let cursor = 0;
  let spokenSoFar = 0;
  return chunks.map((c) => {
    const needle = c.text.trim();
    const at = needle ? input.indexOf(needle, cursor) : -1;
    let range: TextRange | null = serverRange(input, c) ?? (at !== -1 ? { from: at, to: at + needle.length } : alignByWords(input, inputWords, needle, cursor));
    if (!range) {
      const from = Math.min(input.length, Math.max(cursor, Math.round((spokenSoFar / totalSpoken) * input.length)));
      const to = Math.min(input.length, Math.round(((spokenSoFar + c.text.length) / totalSpoken) * input.length));
      range = { from, to: Math.max(from, to) };
    }
    cursor = Math.max(cursor, range.to);
    spokenSoFar += c.text.length;
    return range;
  });
}

/** Index of the chunk playing at `t` seconds, or -1 before the first chunk. */
export function activeChunkIndex(starts: number[], t: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((starts[mid] ?? Infinity) <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Splits text into plain (index -1) and chunk pieces so the UI can mark the active one. */
export function sliceByRanges(input: string, ranges: TextRange[]): { text: string; index: number }[] {
  const out: { text: string; index: number }[] = [];
  let at = 0;
  ranges.forEach((r, index) => {
    const from = Math.max(r.from, at);
    if (from > at) out.push({ text: input.slice(at, from), index: -1 });
    if (r.to > from) {
      out.push({ text: input.slice(from, r.to), index });
      at = r.to;
    }
  });
  if (at < input.length) out.push({ text: input.slice(at), index: -1 });
  return out;
}
