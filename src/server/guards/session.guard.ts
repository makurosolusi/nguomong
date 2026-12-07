import { approvalOrApproved, type ApprovalStatus } from "../../shared/approval";
import { hasRole, type Role } from "../../shared/roles";
import type { AuthHolder } from "../auth/auth.holder";
import { ApiError } from "../http/errors";
import { ipOf, type ApiContext } from "../routes/context";
import { roleOrUser } from "./policy";

/** The signed-in user behind a request, with what `/api/session` and the guards need. */
export interface SessionInfo {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  locale: string | null;
  theme: string | null;
  banned: boolean;
  approvalStatus: ApprovalStatus;
  /** Id of the super_admin impersonating this user, else null. */
  impersonatedBy: string | null;
}

/** Session lookup the guards inject; `betterAuthSessions` adapts the auth holder, tests pass a fake. */
export interface SessionSource {
  current(req: Request): Promise<SessionInfo | null>;
  /** Ends impersonation; the response carries the restored admin cookie. */
  stopImpersonating(req: Request): Promise<Response>;
}

interface BetterAuthSession {
  session: { impersonatedBy?: string | null };
  user: { id: string; name: string; email: string; image?: string | null; role?: string | null; banned?: boolean | null; approvalStatus?: string | null; locale?: string | null; theme?: string | null };
}

/** Adapts the live better-auth instance (re-read per call: the holder swaps it on config change). */
export function betterAuthSessions(holder: Pick<AuthHolder, "current">): SessionSource {
  return {
    async current(req) {
      const s = (await holder.current.api.getSession({ headers: req.headers })) as BetterAuthSession | null;
      if (!s) return null;
      const u = s.user;
      return {
        userId: u.id, name: u.name, email: u.email, image: u.image ?? null, role: roleOrUser(u.role),
        locale: u.locale ?? null, theme: u.theme ?? null, banned: u.banned === true, approvalStatus: approvalOrApproved(u.approvalStatus), impersonatedBy: s.session.impersonatedBy ?? null,
      };
    },
    stopImpersonating: (req) => holder.current.api.stopImpersonating({ headers: req.headers, asResponse: true }),
  };
}

const forbidden = (message = "You do not have access to this resource.") => new ApiError(403, "invalid_request_error", "forbidden", message);

/**
 * Signed-in, not banned, approved. Throws 401 (no session), 403 `account_banned` or 403 `account_pending`. Counts the per-IP limit first.
 * This is the one approval check of every session-guarded route; `allowPending` is for routes a pending account may still use.
 */
export async function requireSession(req: Request, ctx: ApiContext, sessions: SessionSource, opts: { allowPending?: boolean } = {}): Promise<SessionInfo> {
  ctx.limiter.check([`ip:${ipOf(req, ctx) ?? "unknown"}`]);
  const s = await sessions.current(req);
  if (!s) throw new ApiError(401, "invalid_request_error", "unauthenticated", "Sign in to continue.");
  if (s.banned) throw new ApiError(403, "invalid_request_error", "account_banned", "This account is banned.");
  if (s.approvalStatus === "pending" && !opts.allowPending) throw ApiError.accountPending();
  return s;
}

/** `requireSession` plus a minimum role; throws 403 `forbidden` below it. */
export async function requireRole(min: Role, req: Request, ctx: ApiContext, sessions: SessionSource): Promise<SessionInfo> {
  const s = await requireSession(req, ctx, sessions);
  if (!hasRole(s.role, min)) throw forbidden();
  return s;
}
