import { APIError } from "better-auth/api";
import type { ClaimPort, HookContext, HookUser } from "./claim-port";

/** Role of the instance claimer; the only role that may be created while DISABLE_SIGNUP is on. */
const CLAIM_ROLE = "super_admin";
const ADMIN_PATH = "/admin/";

export interface ClaimHookOptions {
  disableSignup: boolean;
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
            return { data: { ...user, role } };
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
