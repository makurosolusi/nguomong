/** ANSI helpers. Colors only on a TTY, never with NO_COLOR, TERM=dumb or `--no-color`. */

export function colorEnabled(isTTY: boolean, env: Record<string, string | undefined> = process.env, colorFlag?: boolean): boolean {
  return isTTY && colorFlag !== false && !env.NO_COLOR && env.TERM !== "dumb";
}

const wrap = (open: number, close: number) => (on: boolean, s: string) => (on ? `\x1b[${open}m${s}\x1b[${close}m` : s);

export const bold = wrap(1, 22);
export const dim = wrap(2, 22);
export const red = wrap(31, 39);
export const green = wrap(32, 39);
export const yellow = wrap(33, 39);
export const cyan = wrap(36, 39);

/** Removes ANSI escapes (for width math and tests). */
export const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, "");
