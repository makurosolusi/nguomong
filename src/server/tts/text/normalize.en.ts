// English "full" normalization: numbers, currency, dates, times, percent, ordinals, abbreviations.
import { digitWordEn, intWordsEn, ordinalWordsEn, yearWordsEn } from "./numbers.en.ts";
import { applyAbbreviations, applyUnits, numberWords, type Abbr, type NumberWords } from "./normalize.shared.ts";

const NW: NumberWords = { int: intWordsEn, digit: digitWordEn, point: "point", minus: "minus" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// En notation: "," groups thousands, "." is the decimal mark.
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?`;
const NUM = String.raw`(-)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?`;
const NOT_AFTER_WORD = String.raw`(?<![\p{L}\d])`;

const DATE_NAMED = new RegExp(
  String.raw`(?<![\p{L}])(${MONTHS.join("|")})\s+(\d{1,2})(?:st|nd|rd|th)?(?:(,?)\s+(\d{4})(?!\d))?(?!\d)`, "giu");
const DATE_NUMERIC = /(?<![\d./-])(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/g;
const TIME = /(?<![\d.,:])(\d{1,2}):([0-5]\d)(?:\s*(am|pm)\b)?(?!\d)/giu;
const MONEY = new RegExp(String.raw`([$€])\s?${AMOUNT}(?:\s?(thousand|million|billion|trillion))?`, "gu");
const PERCENT = new RegExp(`${NOT_AFTER_WORD}${NUM}\\s*%`, "gu");
const ORDINAL = /(?<![\p{L}\d])(\d{1,3}(?:,\d{3})*|\d+)(?:st|nd|rd|th)\b/giu;
const NUMBER = new RegExp(NOT_AFTER_WORD + NUM, "gu");

const UNITS = { km: "kilometer", kg: "kilogram", cm: "centimeter", mm: "millimeter", ml: "milliliter", mg: "milligram" };
const CURRENCY: Record<string, [string, string]> = { $: ["dollar", "cent"], "€": ["euro", "cent"] };

const ABBR: Abbr[] = [
  { k: "mr.", v: "mister" }, { k: "mrs.", v: "missus" }, { k: "ms.", v: "miz" }, { k: "dr.", v: "doctor" },
  { k: "prof.", v: "professor" }, { k: "jr.", v: "junior" }, { k: "sr.", v: "senior" }, { k: "vs.", v: "versus" },
  { k: "approx.", v: "approximately" }, { k: "e.g.", v: "for example" }, { k: "i.e.", v: "that is" },
  { k: "no.", v: "number", before: String.raw`\s*\d` },
  // ponytail: "St." is Saint before a capitalised word, else Street; "Main St. Then" misreads. Needs context to fix.
  { k: "st.", v: "street", end: true, alt: { when: String.raw`\s+\p{Lu}`, v: "saint" } },
  { k: "etc.", v: "et cetera", end: true },
];

const strip = (s: string): string => s.replace(/,/g, "");
const words = (i: string, f?: string, neg = false): string => numberWords(NW, strip(i), f, neg);
const plural = (n: string, unit: string): string => (strip(n) === "1" ? unit : `${unit}s`);

function money(sym: string, i: string, f: string | undefined, scale: string | undefined): string {
  const [unit = "", sub = ""] = CURRENCY[sym] ?? [];
  const cents = f ? Number(f.padEnd(2, "0").slice(0, 2)) : 0;
  const major = `${words(i)}${scale ? ` ${scale}` : ""} ${plural(scale ? "2" : i, unit)}`;
  return cents ? `${major} ${intWordsEn(String(cents))} ${plural(String(cents), sub)}` : major;
}

function timeWords(h: string, mi: string, ap?: string): string {
  const m = Number(mi);
  const minute = m === 0 ? (ap ? "" : " o'clock") : m < 10 ? ` oh ${intWordsEn(String(m))}` : ` ${intWordsEn(String(m))}`;
  const suffix = ap ? ` ${[...ap.toUpperCase()].join(" ")}` : "";
  return intWordsEn(String(Number(h))) + minute + suffix;
}

/** Applies the English rule set (assumes basic normalization already ran). */
export function normalizeEn(text: string): string {
  return applyAbbreviations(
    applyUnits(
      text
        .replace(DATE_NAMED, (_m, mo: string, d: string, comma: string | undefined, y: string | undefined) =>
          `${mo} ${ordinalWordsEn(String(Number(d)))}${y ? `${comma ?? ""} ${yearWordsEn(y)}` : ""}`)
        .replace(DATE_NUMERIC, (m, mo: string, d: string, y: string) => {
          const name = Number(d) <= 31 ? MONTHS[Number(mo) - 1] : undefined;
          return name ? `${name} ${ordinalWordsEn(String(Number(d)))}, ${yearWordsEn(y)}` : m;
        })
        .replace(TIME, (_m, h: string, mi: string, ap?: string) => timeWords(h, mi, ap))
        .replace(MONEY, (_m, sym: string, i: string, f?: string, scale?: string) => money(sym, i, f, scale))
        .replace(PERCENT, (_m, neg: string | undefined, i: string, f?: string) => `${words(i, f, !!neg)} percent`)
        .replace(ORDINAL, (_m, n: string) => ordinalWordsEn(strip(n))),
      UNITS,
      true,
    ),
    ABBR,
  )
    .replace(/\s*&\s*/g, " and ")
    .replace(NUMBER, (_m, neg: string | undefined, i: string, f?: string) => words(i, f, !!neg));
}
