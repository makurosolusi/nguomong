export type StrengthScore = 0 | 1 | 2 | 3 | 4;

const COMMON = ["password", "passw0rd", "qwerty", "letmein", "welcome", "admin", "iloveyou", "123456", "abc123"];

/** Heuristic 0-4 score from length, character variety and obvious weaknesses (not a substitute for a breach check). */
export function scorePassword(pw: string): StrengthScore {
  if (!pw) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  let points = 0;
  if (pw.length >= 8) points++;
  if (pw.length >= 12) points++;
  if (pw.length >= 16) points++;
  if (classes >= 3) points++;
  if (classes === 4 && pw.length >= 10) points++;
  const lower = pw.toLowerCase();
  const weak = COMMON.some((c) => lower.includes(c)) || /^(.)\1+$/.test(pw) || new Set(pw).size <= 3;
  if (weak) points = Math.min(points, 1);
  if (pw.length < 8) points = Math.min(points, 1);
  return Math.min(4, points) as StrengthScore;
}
