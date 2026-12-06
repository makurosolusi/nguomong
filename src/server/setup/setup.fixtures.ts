import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuthHolder } from "../auth/auth.holder";
import { ensureInstanceRow, migrate, openDb, type AppDb } from "../db";
import { createLogger } from "../logger";
import { createClaimPort, type ClaimPortConfig } from "./claim.hooks";

export const PASSWORD = "correct horse battery"; // test-only
export const BASE = "http://localhost:3000";

const cleanups: (() => void)[] = [];
export const lines: string[] = [];
export const logger = createLogger({ level: "info", format: "json", write: (l) => void lines.push(l) });

/** Closes every DB and removes every temp dir made by `boot`; call from afterEach. */
export function cleanup(): void {
  for (const c of cleanups.splice(0)) c();
  lines.length = 0;
}

/** A migrated temp DB + real AuthHolder wired with the real claim port. */
export function boot(cfg: Partial<ClaimPortConfig> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ngm-claim-"));
  const db: AppDb = openDb(join(dir, "app.db"));
  cleanups.push(() => {
    db.$client.close();
    rmSync(dir, { recursive: true, force: true });
  });
  migrate(db);
  ensureInstanceRow(db);
  const config: ClaimPortConfig = { claimMode: "auto", nodeEnv: "production", trustProxy: false, ownerEmail: [], dataDir: dir, ...cfg };
  const claim = createClaimPort({ db, config: () => config, logger });
  const holder = new AuthHolder({ baseUrl: BASE, trustedOrigins: [], disableSignup: false, rateLimitEnabled: false }, { db, logger, secret: "x".repeat(40), claim });
  return { dir, db, config, claim, holder };
}

export const signUp = (holder: AuthHolder, email: string, ip = "10.0.0.1") =>
  holder.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ email, password: PASSWORD, name: "N" }),
    }),
    ip,
  );
