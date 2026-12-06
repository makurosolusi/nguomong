import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { and, eq, lt, or } from "drizzle-orm";
import { WizardDraftSchema } from "../../shared/setup.schema";
import { audit } from "../audit";
import type { AppDb } from "../db";
import { claimSession, instanceState, settings } from "../db/schema";
import type { Logger } from "../logger";
import { DbSettingsStore } from "../settings";
import { tokenFilePath } from "./setup-token";

export type ClaimMethod = "google" | "password" | "headless" | "cli";
/** The `tx` handed to a `db.transaction` callback. */
export type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/** A claim lease protects one in-flight claim from a second one; it lapses on its own so a crashed claim does not lock the instance. */
export const LEASE_MS = 60_000;
/** Settings key (= env var name) holding owner emails pre-registered by `claim --google`; the DB layer of OWNER_EMAIL. */
export const OWNER_EMAIL_KEY = "OWNER_EMAIL";
const CLAIM_ACTION = "instance.claimed";
/** Draft field -> settings key (env var name), written to the settings table when the claim commits. */
const WIZARD_KEYS = { appName: "APP_NAME", baseUrl: "BASE_URL", defaultLocale: "DEFAULT_LOCALE" } as const;

export class ClaimError extends Error {
  constructor(readonly code: "already_claimed" | "lease_lost", message: string) {
    super(message);
  }
}

export const getInstance = (db: Pick<AppDb, "select">) => db.select().from(instanceState).where(eq(instanceState.id, 1)).get();

export const isClaimed = (db: Pick<AppDb, "select">): boolean => getInstance(db)?.state === "claimed";

/** Takes the claim lease with ONE conditional UPDATE: only the caller that changes the row (changes === 1) wins. Null when claimed or leased by someone else. */
export function takeLease(db: AppDb, now: Date = new Date()): string | null {
  const leaseId = randomUUID();
  const free = or(eq(instanceState.state, "unclaimed"), and(eq(instanceState.state, "claiming"), lt(instanceState.leaseUntil, now)));
  const r = db.update(instanceState)
    .set({ state: "claiming", leaseId, leaseUntil: new Date(now.getTime() + LEASE_MS) })
    .where(and(eq(instanceState.id, 1), free))
    .returning({ id: instanceState.id })
    .all();
  return r.length === 1 ? leaseId : null;
}

/** Whether `leaseId` is the live lease (state claiming, not lapsed). */
export function holdsLease(db: AppDb, leaseId: string, now: Date = new Date()): boolean {
  const s = getInstance(db);
  return s?.state === "claiming" && s.leaseId === leaseId && !!s.leaseUntil && s.leaseUntil > now;
}

/** Gives the lease back after a failed claim so the next attempt does not wait for it to lapse. */
export function releaseLease(db: AppDb, leaseId: string): void {
  db.update(instanceState).set({ state: "unclaimed", leaseId: null, leaseUntil: null })
    .where(and(eq(instanceState.id, 1), eq(instanceState.state, "claiming"), eq(instanceState.leaseId, leaseId))).run();
}

export interface FinishClaimInput {
  userId: string;
  method: ClaimMethod;
  leaseId: string;
  ip?: string;
  ua?: string;
  /** Settings (env var name -> value) committed together with the claim. */
  wizardSettings?: Record<string, string>;
  now?: Date;
}

/**
 * Completes the claim inside the caller's transaction: still-held lease -> claimed + owner + method, wizard settings saved,
 * token and claim sessions cleared, audit row written. Throws ClaimError (rolling the transaction back) if someone else claimed first.
 */
export function finishClaim(tx: Tx, i: FinishClaimInput): void {
  const now = i.now ?? new Date();
  const r = tx.update(instanceState)
    .set({ state: "claimed", ownerUserId: i.userId, claimMethod: i.method, claimedAt: now, leaseId: null, leaseUntil: null, tokenHash: null, tokenExpiresAt: null })
    .where(and(eq(instanceState.id, 1), eq(instanceState.state, "claiming"), eq(instanceState.leaseId, i.leaseId)))
    .returning({ id: instanceState.id })
    .all();
  if (r.length !== 1) throw new ClaimError("already_claimed", "This instance has already been claimed.");
  for (const [key, value] of Object.entries(i.wizardSettings ?? {})) {
    const row = { value, updatedAt: now, updatedBy: i.userId };
    tx.insert(settings).values({ key, ...row }).onConflictDoUpdate({ target: settings.key, set: row }).run();
  }
  tx.delete(claimSession).run();
  audit(tx, { action: CLAIM_ACTION, actorUserId: i.userId, targetType: "instance", targetId: "1", ip: i.ip, userAgent: i.ua, data: { method: i.method, ip: i.ip, ua: i.ua } });
}

/** After the claim commits: the plaintext token must not outlive it. */
export const deleteTokenFile = (dataDir: string): void => rmSync(tokenFilePath(dataDir), { force: true });

/** True for an absolute http(s) URL (a draft BASE_URL becomes OAuth callbacks and links, so no other scheme is acceptable). */
const isHttpUrl = (s: string): boolean => {
  try {
    return ["http:", "https:"].includes(new URL(s).protocol);
  } catch {
    return false;
  }
};

/** Settings from the saved wizard draft (`instance_state.wizard_json`); an incomplete, corrupt or non-http(s) draft contributes nothing (a warning says why). */
export function wizardSettingsOf(db: AppDb, logger?: Pick<Logger, "warn">): Record<string, string> {
  const raw = getInstance(db)?.wizardJson ?? "{}";
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    logger?.warn("wizard draft is not valid JSON; ignoring it", { error: e instanceof Error ? e.message : String(e), length: raw.length });
    return {};
  }
  const draft = WizardDraftSchema.safeParse(json);
  if (!draft.success) return {};
  if (!isHttpUrl(draft.data.baseUrl)) {
    logger?.warn("wizard draft baseUrl is not an http(s) URL; ignoring the draft", { scheme: draft.data.baseUrl.split(":")[0] });
    return {};
  }
  return Object.fromEntries(Object.entries(WIZARD_KEYS).map(([field, key]) => [key, String(draft.data[field as keyof typeof WIZARD_KEYS])]));
}

/** Owner emails stored by `claim --google` (equivalent to OWNER_EMAIL, saved in the DB). */
export function storedOwnerEmails(db: AppDb): string[] {
  return (new DbSettingsStore(db).get(OWNER_EMAIL_KEY) ?? "").split(",").map((e) => e.trim()).filter(Boolean);
}

/** Adds `email` to the stored owner list (deduplicated, case-insensitive) and returns the list. */
export function addStoredOwnerEmail(db: AppDb, email: string): string[] {
  const list = storedOwnerEmails(db);
  if (!list.some((e) => e.toLowerCase() === email.toLowerCase())) list.push(email);
  new DbSettingsStore(db).set(OWNER_EMAIL_KEY, list.join(","));
  return list;
}
