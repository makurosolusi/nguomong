// English number-to-words (integers up to 10^18, digit-by-digit fallback beyond), ordinals and years.
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
  "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", "thousand", "million", "billion", "trillion", "quadrillion"];
const ORDINAL_IRREGULAR: Record<string, string> = {
  one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth",
};

/** Spells one digit character ("7" -> "seven"). */
export function digitWordEn(d: string): string {
  return ONES[Number(d)] ?? "";
}

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h > 0) parts.push(`${ONES[h]} hundred`);
  if (r > 0 && r < 20) parts.push(ONES[r] ?? "");
  else if (r >= 20) parts.push(r % 10 ? `${TENS[Math.floor(r / 10)]}-${ONES[r % 10]}` : (TENS[r / 10] ?? ""));
  return parts.join(" ");
}

/** Spells a non-negative integer given as a digit string ("1001" -> "one thousand one"). */
export function intWordsEn(digits: string): string {
  const n = BigInt(digits);
  if (n === 0n) return "zero";
  const groups: number[] = [];
  for (let v = n; v > 0n; v /= 1000n) groups.push(Number(v % 1000n));
  if (groups.length > SCALES.length) return [...digits].map(digitWordEn).join(" ");
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i] ?? 0;
    if (g === 0) continue;
    parts.push(i === 0 ? below1000(g) : `${below1000(g)} ${SCALES[i]}`);
  }
  return parts.join(" ");
}

/** Ordinal words for a digit string ("3" -> "third", "21" -> "twenty-first"). */
export function ordinalWordsEn(digits: string): string {
  const words = intWordsEn(digits);
  const [, head = "", last = ""] = /^(.*?)([a-z]+)$/.exec(words) ?? [];
  const ord = ORDINAL_IRREGULAR[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return head + ord;
}

/** Year as spoken: 1945 -> "nineteen forty-five", 2005 -> "two thousand five", 1900 -> "nineteen hundred". */
export function yearWordsEn(year: string): string {
  const y = Number(year);
  if (year.length !== 4 || y < 1100 || (y >= 2000 && y < 2010)) return intWordsEn(year);
  const hi = Math.floor(y / 100);
  const lo = y % 100;
  if (lo === 0) return `${intWordsEn(String(hi))} hundred`;
  return `${intWordsEn(String(hi))} ${lo < 10 ? "oh " : ""}${intWordsEn(String(lo))}`;
}
