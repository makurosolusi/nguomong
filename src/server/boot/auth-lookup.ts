import { eq } from "drizzle-orm";
import type { AuthHolder } from "../auth/auth.holder";
import type { AuthLookup } from "../auth/principal";
import type { AppDb } from "../db";
import { user } from "../db/schema";

/** Adapts the live better-auth instance (read through the holder, so rebuilds are followed) to what `/v1` needs. */
export function authLookup(holder: AuthHolder, db: AppDb): AuthLookup {
  return {
    async verifyApiKey(key) {
      const res = await holder.current.api.verifyApiKey({ body: { key } });
      if (!res.valid || !res.key) {
        const err = res.error as { code?: string; details?: { tryAgainIn?: number } } | null;
        return err?.code === "RATE_LIMITED" ? { error: "rate_limited", retryAfterSec: Math.max(1, Math.ceil(err.details?.tryAgainIn ?? 1)) } : null;
      }
      const userId = res.key.referenceId;
      const owner = db.select({ banned: user.banned, banExpires: user.banExpires, approvalStatus: user.approvalStatus }).from(user).where(eq(user.id, userId)).get();
      if (!owner) return null; // owner deleted
      return { userId, keyId: res.key.id, banned: owner.banned === true && !(owner.banExpires && owner.banExpires.getTime() <= Date.now()), pending: owner.approvalStatus === "pending" };
    },
    async sessionFromRequest(req) {
      const s = await holder.current.api.getSession({ headers: req.headers });
      if (!s) return null;
      const u = s.user as { id: string; role?: string | null; banned?: boolean | null; approvalStatus?: string | null };
      return { userId: u.id, role: u.role ?? "user", banned: u.banned === true, pending: u.approvalStatus === "pending" };
    },
  };
}
