import { CliError } from "./registry";

const EXIT_USAGE = 2;

export interface PromptOptions {
  /** `--yes`: answer confirmations without asking. */
  yes?: boolean;
  /** Override terminal detection (tests). Default: stdin and stdout are both TTYs. */
  isTTY?: boolean;
  /** Override the line reader (tests). Default: the global `prompt`. */
  ask?: (message: string) => string | null;
}

const hasTerminal = (o: PromptOptions) => o.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** y/N question. `--yes` passes; with no terminal and no `--yes` it fails with exit 2 instead of hanging. */
export function confirm(message: string, opts: PromptOptions = {}): boolean {
  if (opts.yes) return true;
  if (!hasTerminal(opts)) throw new CliError(`${message} Re-run with --yes to confirm (no terminal to ask).`, EXIT_USAGE);
  const ask = opts.ask ?? ((m: string) => prompt(m));
  return /^y(es)?$/i.test((ask(`${message} [y/N]`) ?? "").trim());
}

/** Reads a secret from the terminal without echoing it. Needs a TTY. */
export function password(message: string, opts: PromptOptions = {}): Promise<string> {
  if (!hasTerminal(opts)) {
    throw new CliError(`${message}: needs a terminal; pass it as a flag or use --password-stdin.`, EXIT_USAGE);
  }
  const stdin = process.stdin;
  process.stderr.write(`${message}: `);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let buf = "";
    const done = (fn: () => void) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      process.stderr.write("\n");
      fn();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done(() => resolve(buf));
        if (ch === "\x03") return done(() => reject(new CliError("aborted", 1)));
        if (ch === "\x7f" || ch === "\b") buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    stdin.on("data", onData);
  });
}

/** `--password-stdin`: the whole of stdin minus one trailing newline. Empty input is a usage error. */
export async function readStdinSecret(read: () => Promise<string> = () => Bun.stdin.text()): Promise<string> {
  const secret = (await read()).replace(/\r?\n$/, "");
  if (!secret) throw new CliError("--password-stdin: no data on stdin", EXIT_USAGE);
  return secret;
}
