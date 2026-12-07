import { apiKey } from "@better-auth/api-key";
import { admin } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";

/** Prefix of user-issued API keys; `/v1` auth recognises keys by it. */
export const API_KEY_PREFIX = "ngm_";

/** Extra `user` columns beyond the admin plugin's role/banned/banReason/banExpires. */
export const USER_ADDITIONAL_FIELDS = {
  locale: { type: "string", required: false, input: true },
  theme: { type: "string", required: false, input: true },
  /** `pending` | `approved`. Set by the sign-up hook and the admin approve route, never by the client. */
  approvalStatus: { type: "string", required: false, input: false, defaultValue: "approved" },
} as const;

export interface AuthPluginOptions {
  /** Per-key rate limit window in ms. */
  rateLimitWindowMs: number;
  /** Max requests per window per key. */
  rateLimitMax: number;
}

/** Plugin list shared by the schema generator and the runtime auth build; config-free (callers pass values). */
export function authPlugins(opts: AuthPluginOptions) {
  return [
    // Our own admin routes enforce the real rules; better-auth only needs the role names to exist.
    admin({ defaultRole: "user", adminRoles: ["admin", "super_admin"], allowImpersonatingAdmins: true, roles: { user: userAc, admin: adminAc, super_admin: adminAc } }),
    apiKey({
      defaultPrefix: API_KEY_PREFIX,
      enableMetadata: true,
      rateLimit: { enabled: true, timeWindow: opts.rateLimitWindowMs, maxRequests: opts.rateLimitMax },
    }),
  ];
}
