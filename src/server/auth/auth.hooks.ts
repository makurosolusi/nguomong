import { eq } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { hasRole } from "../../shared/roles";
import { audit } from "../audit";
import type { AppDb } from "../db";
import { apikey } from "../db/schema";
import { assertNotLastSuperAdmin } from "../guards/policy";
import { ApiError } from "../http/errors";
import type { ClaimPort, HookContext, HookUser } from "./claim-port";

/** Role of the instance claimer; the only role that may be created while DISABLE_SIGNUP is on. */
const CLAIM_ROLE = "super_admin";
const ADMIN_PATH = "/admin/";

export interface ClaimHookOptions {
  disableSignup: boolean;
  /** REQUIRE_APPROVAL: new self-service accounts start `pending`. Claimers, admins and admin-created accounts never do. */
  requireApproval: boolean;
}

/**
 * better-auth hooks that delegate role assignment to the claim port. DISABLE_SIGNUP is enforced here (not via emailAndPassword.disableSignUp)
 * because that flag would also block the claimer on the password path and the server-side headless claim.
 */
export function claimHooks(claim: ClaimPort, opts: ClaimHookOptions) {
  return {
    databaseHooks: {
      user: {
        create: {
          before: async (user: HookUser, ctx: HookContext | null) => {
            const { role } = await claim.beforeUserCreate(user, ctx);
            const byAdmin = ctx?.path?.startsWith(ADMIN_PATH) ?? false;
            if (opts.disableSignup && role !== CLAIM_ROLE && !byAdmin) throw new APIError("FORBIDDEN", { message: "Sign-up is disabled on this server." });
            const pending = opts.requireApproval && !byAdmin && !hasRole(role, "admin");
            return { data: { ...user, role, approvalStatus: pending ? "pending" : "approved" } };
          },
          after: (user: HookUser, ctx: HookContext | null) => claim.afterUserCreate(user, ctx),
        },
      },
    },
  };
}

/** Google must vouch for the email: an unverified address could be used to claim or take over an account. */
export function requireVerifiedGoogleEmail({ source }: { source: { oauth?: { providerId: string; profile?: Record<string, unknown> } } }) {
  if (source.oauth?.providerId !== "google") return;
  if (source.oauth.profile?.email_verified !== true) return { error: "email_not_verified", errorDescription: "Your Google email address is not verified." };
}

/**
 * Self-service account deletion (`user.deleteUser`). Runs before better-auth deletes the row: refuses the last super_admin,
 * writes the audit row (the actor FK is `set null`, so the id is repeated in `data`) and removes the user's API keys (no FK).
 */
export function deleteUserOptions(db: AppDb) {
  return {
    enabled: true,
    beforeDelete: async (u: { id: string; email: string }, request?: Request) => {
      try {
        db.transaction((tx) => {
          assertNotLastSuperAdmin(tx, u.id);
          audit(tx, { action: "user.delete", actorUserId: u.id, targetType: "user", targetId: u.id, userAgent: request?.headers.get("user-agent") ?? undefined, data: { method: "self", email: u.email } });
          tx.delete(apikey).where(eq(apikey.referenceId, u.id)).run();
        });
      } catch (err) {
        if (err instanceof ApiError) throw new APIError("CONFLICT", { message: err.message, code: "LAST_SUPER_ADMIN" });
        throw err;
      }
    },
  };
}
