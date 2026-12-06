import type { AuthHolder } from "../auth/auth.holder";
import type { AppConfig } from "../config";
import type { AppDb } from "../db";
import type { Logger } from "../logger";
import type { InstanceClaimPort, ServerClaimInit } from "./claim.hooks";
import { getInstance, isClaimed } from "./instance.service";

export interface PasswordClaim {
  name: string;
  email: string;
  password: string;
  init: ServerClaimInit;
}

/** Claims the instance with a password account: signs the user up server-side inside a claim context; the create hooks do the rest atomically. */
export async function claimWithPassword(holder: Pick<AuthHolder, "current">, claim: InstanceClaimPort, c: PasswordClaim): Promise<void> {
  await claim.runServerClaim(c.init, () => holder.current.api.signUpEmail({ body: { name: c.name, email: c.email, password: c.password } }));
}

export type HeadlessResult = "claimed" | "already_claimed" | "not_configured";

export interface HeadlessDeps {
  db: AppDb;
  holder: Pick<AuthHolder, "current">;
  claim: InstanceClaimPort;
  config: Pick<AppConfig, "setupAdminEmail" | "setupAdminPassword" | "setupAdminName" | "setupAppName">;
  logger: Logger;
}

/** First boot with SETUP_ADMIN_EMAIL + SETUP_ADMIN_PASSWORD: claim with that password account. Idempotent; the password is never logged. */
export async function runHeadlessClaim(d: HeadlessDeps): Promise<HeadlessResult> {
  const { setupAdminEmail: email, setupAdminPassword: password, setupAdminName, setupAppName } = d.config;
  if (!email || !password) return "not_configured";
  if (isClaimed(d.db)) return "already_claimed";
  try {
    await claimWithPassword(d.holder, d.claim, {
      email,
      password,
      name: setupAdminName ?? email.split("@")[0] ?? email,
      init: { method: "headless", cookieValid: false, wizardSettings: setupAppName ? { APP_NAME: setupAppName } : undefined },
    });
  } catch (e) {
    throw new Error(`headless claim for ${email} failed: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  }
  d.logger.info("instance claimed by headless setup", { userId: getInstance(d.db)?.ownerUserId });
  return "claimed";
}
