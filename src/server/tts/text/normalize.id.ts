// Indonesian "full" normalization: numbers, currency, dates, times, percent, ordinals, abbreviations.
import { digitWordId, intWordsId } from "./numbers.id.ts";
import { applyAbbreviations, applyUnits, matchCase, numberWords, type Abbr, type NumberWords } from "./normalize.shared.ts";

const NW: NumberWords = { int: intWordsId, digit: digitWordId, point: "koma", minus: "minus" };
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

// Id notation: "." groups thousands, "," is the decimal mark ("3.5" is also read as a decimal).
const AMOUNT = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?`;
const NUM = String.raw`(-)?(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d+))?`;
const NOT_AFTER_WORD = String.raw`(?<![\p{L}\d])`;

const PHONE_INTL = /\+62(?:[ -]?\d{2,5}){2,4}/g;
const PHONE_LOCAL = /(?<![\d.,])0\d{2,3}(?:[ -]?\d{3,5}){2,3}/g;
const DATE_NUMERIC = /(?<![\d./-])(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)/g;
const DATE_NAMED = new RegExp(String.raw`(?<![\d.])(\d{1,2})\s+(${MONTHS.join("|")})\s+(\d{4})(?!\d)`, "giu");
const TIME = /(?:(?<![\p{L}])(pk\.?|pukul)\s*)?(?<![\d.,:])([01]?\d|2[0-3])[.:]([0-5]\d)(?!\d|[.,]\d)/giu;
const RUPIAH = /(?<![\p{L}])Rp\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,-|,(\d+))?(?:\s+(ribu|juta|miliar|triliun))?/giu;
const DOLLAR = new RegExp(String.raw`(?:US)?\$\s?${AMOUNT}`, "gu");
const PERCENT = new RegExp(`${NOT_AFTER_WORD}${NUM}\\s*%`, "gu");
const ORDINAL = /(?<![\p{L}\d])ke-(\d+)(?!\d)/giu;
const NUMBER = new RegExp(NOT_AFTER_WORD + NUM, "gu");

const UNITS = { km: "kilometer", kg: "kilogram", cm: "sentimeter", mm: "milimeter", ml: "mililiter", mg: "miligram" };

const ABBR: Abbr[] = [
  { k: "dr.", v: "dokter" }, { k: "drs.", v: "doktorandus" }, { k: "dra.", v: "doktoranda" }, { k: "ir.", v: "insinyur" },
  { k: "prof.", v: "profesor" }, { k: "bpk.", v: "bapak" }, { k: "sdr.", v: "saudara" }, { k: "sdri.", v: "saudari" },
  { k: "yth.", v: "yang terhormat" }, { k: "jl.", v: "jalan" }, { k: "hlm.", v: "halaman" }, { k: "tgl.", v: "tanggal" },
  { k: "mis.", v: "misalnya" }, { k: "sbg.", v: "sebagai" }, { k: "dg.", v: "dengan" }, { k: "pk.", v: "pukul" },
  { k: "a.n.", v: "atas nama" }, { k: "s.d.", v: "sampai dengan" },
  { k: "no.", v: "nomor", before: String.raw`\s*\d` },
  { k: "dll.", v: "dan lain-lain", end: true }, { k: "dsb.", v: "dan sebagainya", end: true },
  { k: "dst.", v: "dan seterusnya", end: true }, { k: "tsb.", v: "tersebut", end: true },
  { k: "dkk.", v: "dan kawan-kawan", end: true },
  { k: "yg", v: "yang" }, { k: "dgn", v: "dengan" }, { k: "utk", v: "untuk" }, { k: "tdk", v: "tidak" },
];

const strip = (s: string): string => s.replace(/\./g, "");
const words = (i: string, f?: string, neg = false): string => numberWords(NW, strip(i), f, neg);
const readDigits = (s: string): string =>
  [...s].flatMap((c) => (c === "+" ? ["plus"] : /\d/.test(c) ? [digitWordId(c)] : [])).join(" ");
const monthName = (n: number): string | undefined => MONTHS[n - 1];

function timeWords(h: string, mi: string): string {
  const m = Number(mi);
  const minute = m === 0 ? "" : m < 10 ? ` nol ${digitWordId(mi.slice(-1))}` : ` ${intWordsId(String(m))}`;
  return intWordsId(String(Number(h))) + minute;
}

/** Applies the Indonesian rule set (assumes basic normalization already ran). */
export function normalizeId(text: string): string {
  return applyAbbreviations(
    applyUnits(
      text
        .replace(PHONE_INTL, readDigits)
        .replace(PHONE_LOCAL, (m) => (m.replace(/\D/g, "").length >= 9 ? readDigits(m) : m))
        .replace(DATE_NAMED, (_m, d: string, mo: string, y: string) => `${words(d)} ${mo} ${words(y)}`)
        .replace(DATE_NUMERIC, (m, d: string, mo: string, y: string) => {
          const name = Number(d) <= 31 ? monthName(Number(mo)) : undefined;
          return name ? `${words(d)} ${name} ${words(y)}` : m;
        })
        .replace(TIME, (_m, pre: string | undefined, h: string, mi: string) =>
          (pre ? `${matchCase(pre, "pukul")} ` : "") + timeWords(h, mi))
        .replace(RUPIAH, (_m, i: string, f: string | undefined, scale: string | undefined) =>
          `${words(i, f && /[1-9]/.test(f) ? f : undefined)}${scale ? ` ${scale}` : ""} rupiah`)
        .replace(DOLLAR, (_m, i: string, f?: string) => `${words(i, f)} dolar`)
        .replace(PERCENT, (_m, neg: string | undefined, i: string, f?: string) => `${words(i, f, !!neg)} persen`)
        .replace(ORDINAL, (m, n: string) => (n === "1" ? matchCase(m, "pertama") : matchCase(m, `ke${intWordsId(n)}`))),
      UNITS,
      false,
    ),
    ABBR,
  )
    .replace(/\s*&\s*/g, " dan ")
    .replace(NUMBER, (_m, neg: string | undefined, i: string, f?: string) => words(i, f, !!neg));
}
