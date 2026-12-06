import { describe, expect, test } from "bun:test";
import { en } from "./en";
import { id } from "./id";

function flatten(obj: object, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [ck, cv] of flatten(v as object, key)) out.set(ck, cv);
  }
  return out;
}

const enKeys = flatten(en);
const idKeys = flatten(id);
const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();

describe("i18n dictionaries", () => {
  test("every key exists in both en and id", () => {
    expect([...enKeys.keys()].filter((k) => !idKeys.has(k))).toEqual([]);
    expect([...idKeys.keys()].filter((k) => !enKeys.has(k))).toEqual([]);
  });

  test("no empty strings", () => {
    for (const [k, v] of [...enKeys, ...idKeys]) expect(v.trim().length > 0 ? k : `${k} is empty`).toBe(k);
  });

  test("interpolation placeholders match between locales", () => {
    for (const [k, v] of enKeys) expect([k, placeholders(idKeys.get(k) ?? "")]).toEqual([k, placeholders(v)]);
  });

  test("every literal t(...) key used in the source exists", async () => {
    const used = new Set<string>();
    for await (const file of new Bun.Glob("src/client/**/*.{ts,tsx}").scan(".")) {
      if (file.endsWith(".test.ts")) continue;
      const src = await Bun.file(file).text();
      // Files bound to a registerStrings() namespace resolve keys there; each namespace has its own parity test.
      if (/useTranslation\(\s*["'`]/.test(src)) continue;
      for (const m of src.matchAll(/\bt\(\s*["'`]([a-zA-Z][\w.]*)["'`]/g)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((k) => !enKeys.has(k))).toEqual([]);
  });
});
