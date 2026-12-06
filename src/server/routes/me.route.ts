import type { AnyElysia } from "elysia";
import { UsageQuerySchema } from "../../shared/admin.schema";
import type { AppPlugin } from "../app";
import type { AppDb } from "../db";
import { requireSession, type SessionSource } from "../guards";
import { myUsage } from "../guards/admin.queries";
import { parseQuery } from "../guards/request.parse";
import { jsonResponse } from "../http/errors";

/** `GET /api/me/usage`: the caller's own daily usage. */
export const meRoutes = ({ db, sessions }: { db: AppDb; sessions: SessionSource }): AppPlugin => (app: AnyElysia, ctx) => {
  app.get("/api/me/usage", async ({ request }) => {
    const me = await requireSession(request, ctx, sessions);
    return jsonResponse(myUsage(db, me.userId, parseQuery(request, UsageQuerySchema)));
  });
};
