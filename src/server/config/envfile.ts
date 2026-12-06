import { readFileSync } from "node:fs";
import { ConfigError } from "./schema";

const KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\\": "\\", '"': '"' };

/**
 * Parse `.env` text: `KEY=VALUE`, optional `export ` prefix, `#` comments, empty values,
 * single quotes (literal) and double quotes (escapes `\n \r \t \\ \"`, may span lines). No `${}` interpolation.
 * Throws a ConfigError naming `name:line`.
 */
export function parseEnvFile(text: string, name: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const fail = (line: number, msg: string): never => {
    throw new ConfigError(`${name}:${line}: ${msg}`);
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = (lines[i] as string).trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const at = i + 1;
    const stmt = trimmed.replace(/^export\s+/, "");
    const eq = stmt.indexOf("=");
    if (eq < 0) fail(at, `expected KEY=VALUE, got "${stmt.slice(0, 20)}"`);
    const key = stmt.slice(0, eq).trim();
    if (!KEY.test(key)) fail(at, `invalid variable name "${key}"`);
    const rest = stmt.slice(eq + 1).trimStart();
    const quote = rest[0];

    if (quote !== '"' && quote !== "'") {
      out.set(key, rest.replace(/(^|\s)#.*$/, "").trim());
      continue;
    }
    // Quoted: scan for the closing quote, pulling in following lines when the value spans several.
    let buf = rest.slice(1);
    let value = "";
    for (;;) {
      let end = -1;
      for (let k = 0; k < buf.length; k++) {
        if (quote === '"' && buf[k] === "\\" && k + 1 < buf.length) {
          const next = buf[k + 1] as string;
          value += ESCAPES[next] ?? `\\${next}`;
          k++;
        } else if (buf[k] === quote) {
          end = k;
          break;
        } else value += buf[k];
      }
      if (end >= 0) {
        const after = buf.slice(end + 1).trim();
        if (after && !after.startsWith("#")) fail(at, `unexpected text after the closing quote of ${key}`);
        break;
      }
      if (++i >= lines.length) fail(at, `unterminated ${quote} quote for ${key}`);
      value += "\n";
      buf = lines[i] as string;
    }
    out.set(key, value);
  }
  return out;
}

/** Read and parse one env file. `null` when it does not exist and `required` is false. */
export function readEnvFile(path: string, name: string, required: boolean): Map<string, string> | null {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (cause) {
    if (!required && (cause as NodeJS.ErrnoException).code === "ENOENT") return null;
    const why = (cause as NodeJS.ErrnoException).code === "ENOENT" ? "not found" : cause instanceof Error ? cause.message : String(cause);
    throw new ConfigError(`env file ${name}: ${why}`);
  }
  return parseEnvFile(text, name);
}
