import { eq } from "drizzle-orm";
import type { AnyElysia } from "elysia";
import { INSTANCE_STATES, type InstanceState, type Session } from "../../shared/session.schema";
import type { AppPlugin } from "../app";
import { audit } from "../audit";
import type { AppDb } from "../db";
import { instanceState } from "../db/schema";
import { requireSession, type SessionSource } from "../guards";
import { ApiError, jsonResponse } from "../http/errors";
import { ipOf } from "./context";

export interface SessionRouteDeps {
  db: AppDb;
  sessions: SessionSource;
}

function instanceOf(db: AppDb): InstanceState {
  const s = db.select({ state: instanceState.state }).from(instanceState).where(eq(instanceState.id, 1)).get()?.state;
  return INSTANCE_STATES.find((x) => x === s) ?? "unclaimed";
}

/** `GET /api/session` (public) and `POST /api/session/stop-impersonating`. */
export const sessionRoutes = ({ db, sessions }: SessionRouteDeps): AppPlugin => (app: AnyElysia, ctx) => {
  app
    .get("/api/session", async ({ request }) => {
      const s = await sessions.current(request);
      const user = s && !s.banned ? { id: s.userId, name: s.name, email: s.email, image: s.image, role: s.role, locale: s.locale, theme: s.theme, approvalStatus: s.approvalStatus } : null;
      const body: Session = { instance: instanceOf(db), user: user as Session["user"], impersonatedBy: user ? (s?.impersonatedBy ?? null) : null };
      return jsonResponse(body, 200, { "Cache-Control": "no-store" });
    })
    .post("/api/session/stop-impersonating", async ({ request }) => {
      const me = await requireSession(request, ctx, sessions, { allowPending: true }); // an admin impersonating a pending account must be able to leave it
      if (!me.impersonatedBy) throw ApiError.invalid("This session is not impersonating anyone.", null, "not_impersonating");
      const res = await sessions.stopImpersonating(request);
      if (!res.ok) throw new ApiError(500, "server_error", "stop_impersonating_failed", "Could not end impersonation.");
      audit(db, { action: "user.impersonate_stop", actorUserId: me.impersonatedBy, targetType: "user", targetId: me.userId, ip: ipOf(request, ctx), userAgent: request.headers.get("user-agent") ?? undefined });
      const out = jsonResponse({ ok: true });
      for (const c of res.headers.getSetCookie()) out.headers.append("Set-Cookie", c);
      return out;
    });
};
