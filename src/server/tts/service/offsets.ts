// Maps spoken chunks back to character spans of the ORIGINAL request input (UTF-16 offsets, end exclusive).
//
// Cleaning and normalization rewrite the text ("Rp 15.000" -> "lima belas ribu rupiah"), so spoken text cannot be
// searched for in the input. Instead the input is cut into sentences (the same splitter the chunker uses, so the
// units line up with the chunks), each sentence is cleaned + normalized on its own to learn how much speech it
// yields, and chunk boundaries are placed by walking that speech length. A boundary on a sentence edge is exact;
// a boundary inside a sentence (long sentence cut at a comma or length) is interpolated and snapped to the nearest
// whitespace. Spans are contiguous: chunk 0 starts at 0, each chunk starts where the previous ended, the last ends
// at input.length, so the spans cover the whole input in order without overlap.
import { cleanText, normalize, type Chunk, type NormalizeLevel } from "../text";
import { splitSentences } from "../text/chunk.ts";

export interface Span {
  start: number;
  end: number;
}

interface Unit {
  /** Where this unit's slice of the input begins (the previous unit's end; 0 for the first). */
  from: number;
  /** The sentence itself within the input. */
  sentence: Span;
  /** Spoken length of the sentence, whitespace excluded. */
  spoken: number;
}

const spokenLength = (s: string): number => s.replace(/\s+/g, "").length;

function sentenceUnits(input: string, lang: string, level: NormalizeLevel): Unit[] {
  const paragraphs: Span[] = [];
  let at = 0;
  for (const m of input.matchAll(/\n\s*\n/g)) {
    paragraphs.push({ start: at, end: m.index });
    at = m.index + m[0].length;
  }
  paragraphs.push({ start: at, end: input.length });

  const units: Unit[] = [];
  let from = 0;
  for (const p of paragraphs) {
    let cursor = p.start;
    for (const s of splitSentences(input.slice(p.start, p.end))) {
      const start = input.indexOf(s, cursor);
      if (start < 0) continue; // cannot happen: sentences are trimmed slices of the paragraph
      cursor = start + s.length;
      units.push({ from, sentence: { start, end: cursor }, spoken: spokenLength(normalize(cleanText(s), lang, level)) });
      from = cursor;
    }
  }
  return units;
}

/** Input offset where `spoken` characters of speech have been uttered. */
function offsetAt(units: Unit[], input: string, spoken: number): number {
  let before = 0;
  for (const u of units) {
    if (spoken < before + u.spoken) {
      if (spoken === before) return u.from;
      const { start, end } = u.sentence;
      const guess = Math.round(start + ((spoken - before) / u.spoken) * (end - start));
      for (let d = 0; d <= end - start; d++) {
        if (guess - d > start && /\s/.test(input.charAt(guess - d))) return guess - d;
        if (guess + d < end && /\s/.test(input.charAt(guess + d))) return guess + d;
      }
      return guess;
    }
    before += u.spoken;
  }
  return input.length;
}

/** One span of `input` per chunk, in order. */
export function chunkSpans(input: string, lang: string, level: NormalizeLevel, chunks: Chunk[]): Span[] {
  const units = sentenceUnits(input, lang, level);
  const total = units.reduce((n, u) => n + u.spoken, 0);
  const chunkTotal = chunks.reduce((n, c) => n + spokenLength(c.text), 0) || 1;
  let done = 0;
  let from = 0;
  return chunks.map((c, i) => {
    done += spokenLength(c.text);
    const end = i === chunks.length - 1 ? input.length : Math.max(from, offsetAt(units, input, (done / chunkTotal) * total));
    const span = { start: from, end };
    from = end;
    return span;
  });
}
