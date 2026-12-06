export interface ChunkInfo {
  text: string;
  /** Seconds into the stream at which this chunk's audio starts. */
  startSec: number;
  /** Optional character range in the original input, when the server provides it. */
  start?: number;
  end?: number;
}
export interface TextRange {
  from: number;
  to: number;
}

/** Maps each spoken chunk to a character range of the input (server offsets, then text search, then proportional). */
export function locateSegments(input: string, chunks: ChunkInfo[]): TextRange[] {
  const totalSpoken = chunks.reduce((n, c) => n + c.text.length, 0) || 1;
  let cursor = 0;
  let spokenSoFar = 0;
  return chunks.map((c) => {
    const needle = c.text.trim();
    let range: TextRange;
    if (c.start !== undefined && c.end !== undefined && c.end > c.start) {
      range = { from: c.start, to: Math.min(c.end, input.length) };
    } else {
      const at = needle ? input.indexOf(needle, cursor) : -1;
      if (at !== -1) range = { from: at, to: at + needle.length };
      else {
        const from = Math.min(input.length, Math.max(cursor, Math.round((spokenSoFar / totalSpoken) * input.length)));
        const to = Math.min(input.length, Math.round(((spokenSoFar + c.text.length) / totalSpoken) * input.length));
        range = { from, to: Math.max(from, to) };
      }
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
