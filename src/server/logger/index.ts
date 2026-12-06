import type { LogRing } from "./ring";

export type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "silent";
export type LogFields = Record<string, unknown>;

export interface Logger {
  trace(msg: string, fields?: LogFields): void;
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** Same logger with extra fields on every line (e.g. requestId). */
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  format: "pretty" | "json";
  /** Line sink; defaults to stdout. Tests inject a collector. */
  write?: (line: string) => void;
  /** Also keep every emitted (redacted) record here, for /dev/logs. */
  ring?: LogRing;
}

const ORDER: Record<LogLevel, number> = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, silent: 99 };
const SECRET_FIELD = /key|token|authorization|secret|password|cookie/i;

function redact(fields: LogFields): LogFields {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, SECRET_FIELD.test(k) ? "[redacted]" : v]));
}

const pretty = (v: unknown) => (typeof v === "string" && /^[\w./:@-]+$/.test(v) ? v : JSON.stringify(v));

/** Tiny structured logger: JSON lines or `HH:MM:SS LEVEL msg k=v`. Fields named like secrets are redacted. */
export function createLogger(opts: LoggerOptions, base: LogFields = {}): Logger {
  const write = opts.write ?? ((line: string) => void process.stdout.write(`${line}\n`));
  const emit = (level: Exclude<LogLevel, "silent">, msg: string, fields?: LogFields) => {
    if (ORDER[level] < ORDER[opts.level]) return;
    const all = redact({ ...base, ...fields });
    opts.ring?.push(level, msg, all);
    if (opts.format === "json") return write(JSON.stringify({ time: new Date().toISOString(), level, msg, ...all }));
    const kv = Object.entries(all).map(([k, v]) => `${k}=${pretty(v)}`).join(" ");
    write(`${new Date().toISOString().slice(11, 19)} ${level.toUpperCase().padEnd(5)} ${msg}${kv ? ` ${kv}` : ""}`);
  };
  return {
    trace: (m, f) => emit("trace", m, f),
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (fields) => createLogger(opts, { ...base, ...fields }),
  };
}
