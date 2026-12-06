import type { ClaimMode } from "../../shared/setup.schema";
import type { AppConfig } from "../config";
import { isLoopback } from "../http/auth";

export type ClaimConfig = Pick<AppConfig, "claimMode" | "nodeEnv" | "trustProxy">;

/** Explicit CLAIM_MODE wins; otherwise owner_email when an owner email is known, else token. */
export function resolveClaimMode(cfg: ClaimConfig, owners: readonly string[]): ClaimMode {
  if (cfg.claimMode === "owner-email") return "owner_email";
  if (cfg.claimMode === "first-login") return "first_login";
  if (cfg.claimMode === "token") return "token";
  return owners.length > 0 ? "owner_email" : "token";
}

/** first_login is development-only and needs a direct loopback peer; config validation already refuses the rest at boot. */
export function firstLoginPermitted(cfg: ClaimConfig, ip: string | undefined): boolean {
  return cfg.nodeEnv === "development" && !cfg.trustProxy && isLoopback(ip);
}

/** Case-insensitive match against the owner list. */
export function isOwnerEmail(email: string, owners: readonly string[]): boolean {
  const e = email.trim().toLowerCase();
  return owners.some((o) => o.trim().toLowerCase() === e);
}

/** `kevin@gmail.com` -> `k***@gmail.com`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

/** Masked list for the claim screen, or null when no owner email is set. */
export function ownerHint(owners: readonly string[]): string | null {
  return owners.length > 0 ? owners.map(maskEmail).join(", ") : null;
}
