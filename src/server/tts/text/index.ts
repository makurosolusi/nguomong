import { chunkForLatency, type Chunk } from "./chunk.ts";
import { cleanText } from "./clean.ts";
import { normalize, type NormalizeLevel } from "./normalize.ts";

export { chunkForLatency, splitSentences, type Chunk } from "./chunk.ts";
export { cleanText } from "./clean.ts";
export { normalize, type NormalizeLevel } from "./normalize.ts";

/** Full pipeline: clean -> normalize -> latency chunks. Returns [] when nothing speakable remains. */
export function prepare(input: string, lang: string, level: NormalizeLevel): Chunk[] {
  const cleaned = cleanText(input);
  if (!cleaned) return [];
  return chunkForLatency(normalize(cleaned, lang, level)).filter((c) => /[\p{L}\p{N}]/u.test(c.text));
}
