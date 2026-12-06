export interface PaletteEntry {
  id: string;
  /** Already translated: what the user sees and types against. */
  label: string;
  /** Extra words that also match (group name, route). */
  keywords?: string;
}

const norm = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

/** Entries matching every word of `query`: label-prefix hits first, then label hits, then keyword hits. An empty query keeps the order. */
export function filterPalette<T extends PaletteEntry>(entries: readonly T[], query: string): T[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries];
  const scored: { entry: T; score: number }[] = [];
  for (const entry of entries) {
    const label = norm(entry.label);
    const hay = `${label} ${norm(entry.keywords ?? "")}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const score = label.startsWith(words[0]!) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2;
    scored.push({ entry, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.entry); // stable sort: ties keep nav order
}
