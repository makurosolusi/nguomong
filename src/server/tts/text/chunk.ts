// Sentence splitting and latency-oriented chunking (short first chunk, packed rest).
export interface Chunk {
  text: string;
  pauseAfterMs: number;
}

const PAUSE_SENTENCE_MS = 120;
const PAUSE_CLAUSE_MS = 60;
const PAUSE_PARAGRAPH_MS = 250;
const FIRST_MAX_CHARS = 60;
const MAX_CHARS = 300;
const FIRST_MIN_WORDS = 4;

// Abbreviations whose trailing dot never ends a sentence (id + en).
const NO_SPLIT = new Set(["dr", "drs", "dra", "prof", "ir", "bpk", "sdr", "sdri", "yth", "mr", "mrs", "ms", "jr", "sr", "st",
  "vs", "inc", "ltd", "co", "corp", "ave", "blvd", "jl", "hlm", "tgl", "mis", "sbg", "dg", "pk", "approx"]);

const pauseFor = (text: string): number =>
  /[.!?…]["')\]]*$/.test(text) ? PAUSE_SENTENCE_MS : /[,;:]["')\]]*$/.test(text) ? PAUSE_CLAUSE_MS : 0;

/** True when the dot run ending at `index` belongs to an abbreviation or initial rather than a sentence end. */
function isAbbreviationDot(before: string): boolean {
  const token = (before.split(/\s+/).pop() ?? "").replace(/^["'([]+/, "");
  return NO_SPLIT.has(token.toLowerCase()) || /^\p{Lu}$/u.test(token) || /^\p{L}(?:\.\p{L})+$/u.test(token);
}

/** Splits one paragraph into sentences without breaking on decimals, abbreviations, initials or inline ellipsis. */
export function splitSentences(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of paragraph.matchAll(/[.!?…]+["')\]]*(?=\s|$)/g)) {
    const end = m.index + m[0].length;
    const next = paragraph.slice(end).trimStart().charAt(0);
    if (!/[!?]/.test(m[0])) {
      if (/[\p{Ll}\d]/u.test(next)) continue;
      if (/^\.["')\]]*$/.test(m[0]) && isAbbreviationDot(paragraph.slice(start, m.index))) continue;
    }
    out.push(paragraph.slice(start, end).trim());
    start = end;
  }
  const rest = paragraph.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** Cuts the first sentence to ≤ max chars: at a comma/semicolon after ≥4 words, else at the last space. */
function cutFirst(s: string, max: number): [string, string] {
  if (s.length <= max) return [s, ""];
  for (const m of s.matchAll(/[,;]/g)) {
    const cut = m.index + 1;
    if (cut > max) break;
    if (s.slice(0, m.index).split(/\s+/).length >= FIRST_MIN_WORDS) return [s.slice(0, cut), s.slice(cut).trim()];
  }
  let sp = s.lastIndexOf(" ", max);
  if (sp <= 0) sp = s.indexOf(" ");
  return sp <= 0 ? [s, ""] : [s.slice(0, sp), s.slice(sp + 1).trim()];
}

/** Splits an over-long sentence at clause punctuation, then at spaces, keeping every piece ≤ max. */
function splitLong(s: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  const add = (p: string): void => {
    if (cur && cur.length + 1 + p.length > max) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur} ${p}` : p;
  };
  for (const part of s.split(/(?<=[,;:])\s+/)) {
    if (part.length <= max) {
      add(part);
      continue;
    }
    for (const w of part.split(" ")) {
      // ponytail: a single word longer than max is hard-cut; fine for TTS input, never real prose.
      for (let i = 0; i < w.length || i === 0; i += max) add(w.slice(i, i + max));
    }
  }
  if (cur) out.push(cur);
  return out;
}

function pack(sentences: string[], max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    for (const piece of s.length > max ? splitLong(s, max) : [s]) {
      if (cur && cur.length + 1 + piece.length > max) {
        out.push(cur);
        cur = "";
      }
      cur = cur ? `${cur} ${piece}` : piece;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Short first chunk for low time-to-first-audio, then whole sentences packed up to maxChars. */
export function chunkForLatency(text: string, opts: { firstMaxChars?: number; maxChars?: number } = {}): Chunk[] {
  const firstMax = opts.firstMaxChars ?? FIRST_MAX_CHARS;
  const max = opts.maxChars ?? MAX_CHARS;
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const chunks: Chunk[] = [];
  paragraphs.forEach((para, pi) => {
    const sentences = splitSentences(para);
    const texts: string[] = [];
    if (pi === 0 && sentences[0] !== undefined) {
      const [head, tail] = cutFirst(sentences[0], firstMax);
      texts.push(head);
      sentences.splice(0, 1, ...(tail ? [tail] : []));
    }
    texts.push(...pack(sentences, max));
    const lastPara = pi === paragraphs.length - 1;
    texts.forEach((t, i) =>
      chunks.push({ text: t, pauseAfterMs: i === texts.length - 1 && !lastPara ? PAUSE_PARAGRAPH_MS : pauseFor(t) }));
  });
  return chunks;
}
