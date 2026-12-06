// Indonesian number-to-words (integers up to 10^18, digit-by-digit fallback beyond).
const ONES = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
const SCALES = ["", "ribu", "juta", "miliar", "triliun", "kuadriliun"];

const one = (i: number): string => ONES[i] ?? "";

/** Spells one digit character ("7" -> "tujuh"). */
export function digitWordId(d: string): string {
  return one(Number(d));
}

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h === 1) parts.push("seratus");
  else if (h > 1) parts.push(`${one(h)} ratus`);
  if (r > 0 && r < 12) parts.push(one(r));
  else if (r >= 12 && r < 20) parts.push(`${one(r - 10)} belas`);
  else if (r >= 20) {
    parts.push(`${one(Math.floor(r / 10))} puluh`);
    if (r % 10) parts.push(one(r % 10));
  }
  return parts.join(" ");
}

/** Spells a non-negative integer given as a digit string ("2500000000" -> "dua miliar lima ratus juta"). */
export function intWordsId(digits: string): string {
  const n = BigInt(digits);
  if (n === 0n) return "nol";
  const groups: number[] = [];
  for (let v = n; v > 0n; v /= 1000n) groups.push(Number(v % 1000n));
  if (groups.length > SCALES.length) return [...digits].map(digitWordId).join(" ");
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i] ?? 0;
    if (g === 0) continue;
    if (i === 1 && g === 1) parts.push("seribu");
    else parts.push(i === 0 ? below1000(g) : `${below1000(g)} ${SCALES[i]}`);
  }
  return parts.join(" ");
}
