// Text normalization entry: none | basic (typography) | full (basic + per-language rules).
import { normalizeEn } from "./normalize.en.ts";
import { normalizeId } from "./normalize.id.ts";

export type NormalizeLevel = "none" | "basic" | "full";

/** Unifies whitespace, quotes, dashes and ellipsis; keeps paragraph breaks. */
export function normalizeBasic(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’‚´`]/g, "'")
    .replace(/[‐-―−]/g, "-")
    .replace(/…|\.{4,}/g, "...")
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/(?<!\n)\n(?!\n)/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}

/** Normalizes `text` for speech. Only `id` and `en` get full rules; other languages get basic only. */
export function normalize(text: string, lang: string, level: NormalizeLevel): string {
  if (level === "none") return text;
  const basic = normalizeBasic(text);
  if (level === "basic") return basic;
  const code = lang.toLowerCase().split(/[-_]/)[0];
  if (code === "id") return normalizeId(basic);
  if (code === "en") return normalizeEn(basic);
  return basic;
}
