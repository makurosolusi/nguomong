import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { ClaimMode } from "../../shared/setup.schema";
import { AUTH_BASE_PATH } from "../auth/auth.holder";
import { CLIENT_IP_HEADER } from "../auth/auth.build";
import type { ClaimPort, HookUser } from "../auth/claim-port";
import type { AppConfig } from "../config";
import type { AppDb } from "../db";
import { user as userTable } from "../db/schema";
import { isLocalRequest } from "../http/auth";
import type { Logger } from "../logger";
import { currentClaim, runWithClaim, type ClaimStore } from "./claim-context";
import { firstLoginPermitted, isOwnerEmail, resolveClaimMode } from "./claim-mode";
import {
  ClaimError, deleteTokenFile, finishClaim, getInstance, holdsLease, releaseLease, storedOwnerEmails, takeLease, wizardSettingsOf,
} from "./instance.service";
import { readClaimCookie, verifyClaimSession } from "./setup-token";

export const NOT_OWNER_MESSAGE = "This account is not the owner of this instance";
export const ALREADY_CLAIMED_MESSAGE = "This instance has already been claimed.";
const SUPER_ADMIN = "super_admin";
/** Only the social start and its callback may run before the claim. */
const SOCIAL_PATH = new RegExp(`^${AUTH_BASE_PATH}/(sign-in/social|callback/[\\w-]+)$`);

export type ClaimPortConfig = Pick<AppConfig, "claimMode" | "nodeEnv" | "trustProxy" | "ownerEmail" | "dataDir">;

export interface ClaimPortDeps {
  db: AppDb;
  /** Live config (read per request, so OWNER_EMAIL and CLAIM_MODE changes apply without a rebuild). */
  config: () => ClaimPortConfig;
  logger: Logger;
}

/** Context for a claim started by our own server code (password route, headless boot, CLI) rather than by a browser OAuth callback. */
export type ServerClaimInit = Omit<ClaimStore, "leaseId" | "method"> & { method: Exclude<ClaimStore["method"], "google"> };

export interface InstanceClaimPort extends ClaimPort {
  /** Runs `fn` (which calls `auth.api.signUpEmail`) as a claim attempt; the user-create hooks then claim the instance. */
  runServerClaim<T>(init: ServerClaimInit, fn: () => Promise<T>): Promise<T>;
  /** Effective claim mode right now (owner emails from config and from `claim --google` both count). */
  mode(): ClaimMode;
  ownerEmails(): string[];
}

const refuse = (message: string): never => {
  throw new APIError("FORBIDDEN", { message });
};

/** The real ClaimPort: gates auth while unclaimed and turns the one eligible, lease-holding sign-up into the super_admin. */
export function createClaimPort(deps: ClaimPortDeps): InstanceClaimPort {
  const { db, logger } = deps;
  let claimed = false;
  const isClaimed = (): boolean => (claimed ||= getInstance(db)?.state === "claimed");
  const ownerEmails = () => [...new Set([...deps.config().ownerEmail, ...storedOwnerEmails(db)])];
  const mode = () => resolveClaimMode(deps.config(), ownerEmails());

  /** Null when `store` may claim as `user` (undefined = decision about the request alone), else the refusal text. */
  function refusal(store: ClaimStore, user?: HookUser): string | null {
    if (store.method === "headless" || store.method === "cli") return null;
    if (store.method === "google" && user && user.emailVerified !== true) return "Your Google email address is not verified.";
    const m = mode();
    if (m === "first_login") return firstLoginPermitted(deps.config(), store.ip) ? null : "First-login claiming is only allowed from this machine in development.";
    if (m === "token") return store.cookieValid ? null : "A valid setup session is required. Open the setup link first.";
    // owner_email: only Google can prove the address.
    if (store.method !== "google") return "This instance is claimed by signing in with the owner's Google account.";
    if (!user) return null;
    return user.emailVerified === true && isOwnerEmail(user.email, ownerEmails()) ? null : NOT_OWNER_MESSAGE;
  }

  return {
    mode,
    ownerEmails,

    async allowAuthRequest(req) {
      if (isClaimed()) return undefined;
      const deny = (status: number, code: string, message: string) => Response.json({ code, message }, { status });
      const path = new URL(req.url).pathname;
      if (!SOCIAL_PATH.test(path)) return deny(403, "CLAIM_REQUIRED", "This instance has not been claimed yet.");
      // Proxy headers mean the request did not come straight from a local client; the peer address itself is checked once the claim context has it.
      if (mode() === "first_login" && !isLocalRequest(req, "127.0.0.1")) return deny(403, "CLAIM_REFUSED", "First-login claiming is only allowed from this machine.");
      if (mode() === "token" && !verifyClaimSession(db, readClaimCookie(req))) return deny(403, "CLAIM_REFUSED", "A valid setup session is required.");
      return undefined;
    },

    runInClaimContext(req, fn) {
      if (isClaimed()) return fn();
      return runWithClaim({
        method: "google",
        cookieValid: verifyClaimSession(db, readClaimCookie(req)),
        ip: req.headers.get(CLIENT_IP_HEADER) ?? undefined,
        ua: req.headers.get("user-agent") ?? undefined,
      }, fn);
    },

    runServerClaim: (init, fn) => runWithClaim({ ...init }, fn),

    async beforeUserCreate(user: HookUser) {
      const store = currentClaim();
      // A claim attempt that finds the instance already claimed is refused, never turned into a plain user.
      if (isClaimed()) return store ? refuse(ALREADY_CLAIMED_MESSAGE) : { role: "user" };
      if (!store) return refuse("This instance has not been claimed yet.");
      const why = refusal(store, user);
      if (why) {
        logger.warn("claim refused", { method: store.method, ip: store.ip, mode: mode() });
        return refuse(why);
      }
      if (store.leaseId) {
        if (!holdsLease(db, store.leaseId)) return refuse(ALREADY_CLAIMED_MESSAGE);
      } else {
        store.leaseId = takeLease(db) ?? undefined;
        if (!store.leaseId) return refuse(ALREADY_CLAIMED_MESSAGE);
      }
      return { role: SUPER_ADMIN };
    },

    async afterUserCreate(user: HookUser) {
      const store = currentClaim();
      if (!store?.leaseId || !user.id) return;
      const { leaseId } = store;
      const userId = user.id;
      try {
        db.transaction((tx) => finishClaim(tx, { userId, method: store.method, leaseId, ip: store.ip, ua: store.ua, wizardSettings: { ...wizardSettingsOf(db, logger), ...store.wizardSettings } }));
      } catch (e) {
        // The user row is already written: remove it and free the lease so the instance can be claimed again.
        releaseLease(db, leaseId);
        db.delete(userTable).where(eq(userTable.id, userId)).run();
        logger.error("claim failed, user removed", { userId, method: store.method, error: e instanceof Error ? e.message : String(e) });
        if (e instanceof ClaimError) refuse(ALREADY_CLAIMED_MESSAGE);
        throw new Error(`finishing the instance claim failed for user ${userId}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
      claimed = true;
      store.leaseId = undefined;
      deleteTokenFile(deps.config().dataDir);
      logger.info("instance claimed", { userId, method: store.method });
    },
  };
}
