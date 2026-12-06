import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { AuthHolder } from "../auth/auth.holder";
import { noClaimPort, type ClaimPort } from "../auth/claim-port";
import type { AuthLookup } from "../auth/principal";
import { resolveSecret } from "../auth/secret";
import type { AppConfig, ConfigRuntime } from "../config";
import { ensureInstanceRow, migrate, openDb, type AppDb } from "../db";
import type { Logger } from "../logger";
import type { InstanceClaimPort } from "../setup/claim.hooks";
import { DbSettingsStore } from "../settings";
import { UsageBuffer } from "../usage";
import { authLookup } from "./auth-lookup";

/** Everything the server owns besides HTTP and the TTS engine; later tasks (claim port, setup routes) read it from here. */
export interface Services {
  /** Final config: the runtime's, after DB settings were applied. */
  config: AppConfig;
  runtime?: ConfigRuntime;
  db: AppDb;
  dbPath: string;
  logger: Logger;
  holder: AuthHolder;
  /** The real claim port when `makeClaim` was given. */
  claim?: InstanceClaimPort;
  auth: AuthLookup;
  usage: UsageBuffer;
  /** Flushes usage, then closes the database. Call after the last request finished. */
  close(): void;
}

export interface ServicesOptions {
  runtime?: ConfigRuntime;
  logger: Logger;
  /** Real instance-claim implementation (setup tasks); defaults to "always claimed". */
  claim?: ClaimPort;
  /** Builds the real claim port once the DB is open (it needs the DB and the live config); wins over `claim`. */
  makeClaim?: (db: AppDb, config: () => AppConfig) => InstanceClaimPort;
}

/**
 * Composition root for stateful services. Order: data dir, DB (0600) + migrations + instance row,
 * DB settings into the runtime, signing secret, auth holder (follows config changes), usage buffer.
 */
export async function composeServices(initial: AppConfig, opts: ServicesOptions): Promise<Services> {
  const { runtime, logger } = opts;
  mkdirSync(initial.dataDir, { recursive: true });
  mkdirSync(dirname(initial.dbPath), { recursive: true });
  const db = openDb(initial.dbPath);
  try {
    migrate(db);
    ensureInstanceRow(db);
    if (runtime) await runtime.withSettings(new DbSettingsStore(db));
    const config = runtime?.config ?? initial;
    const secret = resolveSecret(config.betterAuthSecret, config.dataDir);
    const claim = opts.makeClaim?.(db, () => runtime?.config ?? config);
    const holder = new AuthHolder(config, { db, logger, secret, claim: claim ?? opts.claim ?? noClaimPort });
    if (runtime) holder.watch(runtime);
    const usage = new UsageBuffer(db, logger);
    usage.start();
    return {
      config, runtime, db, dbPath: initial.dbPath, logger, holder, claim, usage, auth: authLookup(holder, db),
      close() {
        try {
          usage.stop();
        } finally {
          db.$client.close();
        }
      },
    };
  } catch (cause) {
    db.$client.close();
    throw new Error(`cannot start services (database ${initial.dbPath}): ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}
