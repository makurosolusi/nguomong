import { eq } from "drizzle-orm";
import type { AnyElysia } from "elysia";
import { BanBodySchema, CreateUserBodySchema, UsageQuerySchema, UserListQuerySchema } from "../../shared/admin.schema";
import type { AppPlugin } from "../app";
import type { AppDb } from "../db";
import { user } from "../db/schema";
import {
  assertCanManage, banUser, createUser, deleteUser, requireRole, roleOrUser, unbanUser,
  type Actor, type ManageAction, type SessionInfo, type SessionSource,
} from "../guards";
import { adminStats, adminUsage, listUsers } from "../guards/admin.queries";
import { parseBody, parseQuery } from "../guards/request.parse";
import { ApiError, jsonResponse } from "../http/errors";
import { ipOf, type ApiContext } from "./context";

/** `/api/admin/*`: stats, user list, ban/unban/delete/create and usage. Admin role or above; policy in `guards/policy.ts`. */
export const adminRoutes = ({ db, sessions }: { db: AppDb; sessions: SessionSource }): AppPlugin => (app: AnyElysia, ctx: ApiContext) => {
  const actorOf = (req: Request, me: SessionInfo): Actor => ({ userId: me.userId, method: "api", ip: ipOf(req, ctx), userAgent: req.headers.get("user-agent") ?? undefined });

  /** Authenticates an admin, loads the target and applies the policy; returns the audit actor. */
  const manage = async (req: Request, id: string, action: ManageAction): Promise<Actor> => {
    const me = await requireRole("admin", req, ctx, sessions);
    const target = db.select({ role: user.role }).from(user).where(eq(user.id, id)).get();
    if (!target) throw new ApiError(404, "invalid_request_error", "user_not_found", "No such user.");
    assertCanManage({ id: me.userId, role: me.role }, { id, role: roleOrUser(target.role) }, action);
    return actorOf(req, me);
  };

  app
    .get("/api/admin/stats", async ({ request }) => {
      await requireRole("admin", request, ctx, sessions);
      return jsonResponse(adminStats(db));
    })
    .get("/api/admin/users", async ({ request }) => {
      await requireRole("admin", request, ctx, sessions);
      return jsonResponse(listUsers(db, parseQuery(request, UserListQuerySchema)));
    })
    .post("/api/admin/users", async ({ request }) => {
      const me = await requireRole("admin", request, ctx, sessions);
      const body = await parseBody(request, CreateUserBodySchema);
      if (body.role !== "user" && me.role !== "super_admin") throw new ApiError(403, "invalid_request_error", "forbidden", "Only a super_admin can create elevated accounts.");
      return jsonResponse(await createUser(db, actorOf(request, me), body), 201);
    })
    .post("/api/admin/users/:id/ban", async ({ request, params }) => {
      const by = await manage(request, params.id, "ban");
      banUser(db, by, params.id, await parseBody(request, BanBodySchema, true));
      return jsonResponse({ ok: true });
    })
    .post("/api/admin/users/:id/unban", async ({ request, params }) => {
      unbanUser(db, await manage(request, params.id, "unban"), params.id);
      return jsonResponse({ ok: true });
    })
    .delete("/api/admin/users/:id", async ({ request, params }) => {
      deleteUser(db, await manage(request, params.id, "delete"), params.id);
      return jsonResponse({ ok: true });
    })
    .get("/api/admin/usage", async ({ request }) => {
      await requireRole("admin", request, ctx, sessions);
      return jsonResponse(adminUsage(db, parseQuery(request, UsageQuerySchema)));
    });
};
