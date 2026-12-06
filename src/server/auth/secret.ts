import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SECRET_BYTES = 32;
const SECRET_FILE = "secret.key";
const SECRET_MODE = 0o600;

const secretPath = (dataDir: string): string => join(dataDir, SECRET_FILE);
const generate = (): string => randomBytes(SECRET_BYTES).toString("base64url");

function writePrivate(path: string, value: string, flag: "wx" | "w"): void {
  writeFileSync(path, `${value}\n`, { mode: SECRET_MODE, flag });
  chmodSync(path, SECRET_MODE); // the mode passed to writeFileSync is masked by the umask
}

/** The signing secret: the configured value, else `$DATA_DIR/secret.key` (created 0600 on first run, never regenerated). */
export function resolveSecret(configured: string | undefined, dataDir: string): string {
  if (configured) return configured;
  const path = secretPath(dataDir);
  if (!existsSync(path)) {
    mkdirSync(dataDir, { recursive: true });
    try {
      const fresh = generate();
      writePrivate(path, fresh, "wx");
      return fresh;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw new Error(`cannot create ${path}: ${(e as Error).message}`, { cause: e });
      // another process created it first; use theirs
    }
  }
  const value = readFileSync(path, "utf8").trim();
  if (value.length < SECRET_BYTES) throw new Error(`${path} holds fewer than ${SECRET_BYTES} characters; delete it to generate a new secret`);
  return value;
}

/** Replaces the persisted secret (CLI `secret rotate`). Every existing session stops verifying. */
export function rotateSecret(dataDir: string): string {
  mkdirSync(dataDir, { recursive: true });
  const path = secretPath(dataDir);
  const tmp = `${path}.tmp`;
  const fresh = generate();
  writePrivate(tmp, fresh, "w");
  renameSync(tmp, path);
  return fresh;
}
