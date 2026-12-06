import { statSync } from "node:fs";
import { APIError } from "better-auth/api";
import type { AnyElysia } from "elysia";
import { asc, eq, gt } from "drizzle-orm";
import type { z } from "zod";
import { DevAuditQuerySchema, DevLogsQuerySchema, DevUsersQuerySchema, RoleChangeBodySchema, SettingValueBodySchema, SMTP_NOTICE_KEY } from "../../shared/dev.schema";
import type { Role } from "../../shared/roles";
import type { AppPlugin } from "../app";
import { audit, listAudit, type AuditAction } from "../audit";
import type { AuthHolder } from "../auth/auth.holder";
import { APP_VERSION } from "../cli/help";
import { setUserRole } from "../guards";
import type { ConfigRuntime } from "../config";
import { schema, type AppDb } from "../db";
import { ApiError, jsonResponse } from "../http/errors";
import type { LogRing } from "../logger/ring";
import { SettingsError, settingsView, unsetSetting, updateSetting, type DbSettingsStore, type SettingsErrorCode } from "../settings";
import { ipOf } from "./context";

const DEFAULT_USERS_LIMIT = 50;
const SETTINGS_STATUS: Record<SettingsErrorCode, number> = { unknown: 404, locked: 409, boot: 409, invalid: 400 };

/** Resolves the caller or throws an ApiError (401/403); injected so this file does not depend on the guards module. */
export type RequireSuperAdmin = (req: Request) => Promise<{ userId: string }>;

/** Superseded: `setUserRole` enforces the last-super_admin rule inside its own transaction. Kept only so existing wiring still type-checks. */
export interface DevPolicy {
  assertNotLastSuperAdmin(targetUserId: string, nextRole: Role): void | Promise<void>;
}

/** The slice of better-auth the dev routes drive; `devAuthFromHolder` builds it. */
export interface DevAuth {
  smtpConfigured: boolean;
  /** Starts impersonation; the returned response carries the new session cookie. */
  impersonate(req: Request, userId: string): Promise<Response>;
}

export interface DevRouteDeps {
  db: AppDb;
  runtime: ConfigRuntime;
  store: DbSettingsStore;
  auth: DevAuth;
  logs: LogRing;
  requireSuperAdmin: RequireSuperAdmin;
  policy?: DevPolicy;
  /** Build metadata when the binary was built with it. */
  build?: { commit?: string; date?: string };
}

export const devAuthFromHolder = (holder: AuthHolder): DevAuth => ({
  get smtpConfigured() {
    return holder.smtpConfigured;
  },
  impersonate: (req, userId) => holder.current.api.impersonateUser({ body: { userId }, headers: req.headers, asResponse: true }),
});

const fileSize = (path: string): number | null => {
  try {
    return statSync(path).size;
  } catch {
    return null; // not created yet (or a path outside the data dir that vanished)
  }
};

function parse<T extends z.ZodType>(schemaOf: T, value: unknown, what: string): z.infer<T> {
  const r = schemaOf.safeParse(value);
  if (!r.success) throw ApiError.invalid(`Invalid ${what}: ${r.error.issues[0]?.message ?? "malformed"}.`);
  return r.data;
}
const queryOf = (req: Request) => Object.fromEntries(new URL(req.url).searchParams);
const bodyOf = (req: Request): Promise<unknown> => req.json().catch(() => { throw ApiError.invalid("Malformed JSON body."); });

/** `/api/dev/*`: system info, user roles and impersonation, settings, audit log and server log. All super_admin only. */
export const devRoutes = (deps: DevRouteDeps): AppPlugin => (app: AnyElysia, ctx) => {
  const { db, runtime, store, auth, logs } = deps;
  const actorOf = async (req: Request) => ({ db, userId: (await deps.requireSuperAdmin(req)).userId, ip: ipOf(req, ctx), userAgent: req.headers.get("user-agent") ?? undefined });
  const userRow = (id: string) => {
    const row = db.select({ id: schema.user.id, role: schema.user.role }).from(schema.user).where(eq(schema.user.id, id)).get();
    if (!row) throw new ApiError(404, "invalid_request_error", "user_not_found", "No such user.");
    return row;
  };
  const settingsCall = async (run: () => Promise<{ restartRequired: boolean }>) => {
    try {
      return jsonResponse(await run());
    } catch (e) {
      if (e instanceof SettingsError) throw new ApiError(SETTINGS_STATUS[e.code], "invalid_request_error", `setting_${e.code}`, e.message);
      throw e;
    }
  };

  app
    .get("/api/dev/info", async ({ request }) => {
      await deps.requireSuperAdmin(request);
      const { config, sources } = runtime;
      const inst = db.select({ i: schema.instanceState, ownerName: schema.user.name, ownerEmail: schema.user.email })
        .from(schema.instanceState).leftJoin(schema.user, eq(schema.instanceState.ownerUserId, schema.user.id)).get();
      const dbPath = config.dbPath;
      const kinds: Record<string, number> = {};
      for (const s of Object.values(sources)) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
      return jsonResponse({
        version: APP_VERSION, commit: deps.build?.commit ?? null, buildDate: deps.build?.date ?? null,
        bun: Bun.version, platform: process.platform, arch: process.arch, uptimeSec: Math.round(process.uptime()),
        mode: config.nodeEnv, dataDir: config.dataDir, db: { path: dbPath, sizeBytes: fileSize(dbPath) },
        assets: ctx.state.assetsView(), engine: ctx.state.engineView(), configSources: kinds,
        smtp: { configured: auth.smtpConfigured, noticeKey: auth.smtpConfigured ? null : SMTP_NOTICE_KEY },
        instance: inst ? {
          state: inst.i.state, ownerUserId: inst.i.ownerUserId, ownerName: inst.ownerName, ownerEmail: inst.ownerEmail,
          claimMethod: inst.i.claimMethod, claimedAt: inst.i.claimedAt,
        } : null,
      });
    })
    .get("/api/dev/users", async ({ request }) => {
      await deps.requireSuperAdmin(request);
      const q = parse(DevUsersQuerySchema, queryOf(request), "query");
      const limit = q.limit ?? DEFAULT_USERS_LIMIT;
      const rows = db.select({
        id: schema.user.id, name: schema.user.name, email: schema.user.email, role: schema.user.role, banned: schema.user.banned, createdAt: schema.user.createdAt,
      }).from(schema.user).where(q.cursor ? gt(schema.user.id, q.cursor) : undefined).orderBy(asc(schema.user.id)).limit(limit + 1).all();
      const items = rows.slice(0, limit);
      return jsonResponse({ items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null });
    })
    .post("/api/dev/users/:id/role", async ({ request, params }) => {
      const actor = await actorOf(request);
      const { role } = parse(RoleChangeBodySchema, await bodyOf(request), "body");
      const target = userRow(params.id);
      // One transaction: last-super_admin check, role update and audit row.
      setUserRole(db, { userId: actor.userId, method: "api", ip: actor.ip, userAgent: actor.userAgent }, target.id, role);
      return jsonResponse({ id: target.id, role });
    })
    .post("/api/dev/users/:id/impersonate", async ({ request, params }) => {
      const actor = await actorOf(request);
      const target = userRow(params.id);
      if (target.role === "super_admin") throw new ApiError(403, "invalid_request_error", "cannot_impersonate_super_admin", "A developer account cannot be impersonated.");
      // better-auth refusals (e.g. impersonating an admin) are client errors, not a 500.
      const res = await auth.impersonate(request, target.id).catch((e: unknown) => {
        if (e instanceof APIError) throw new ApiError(e.statusCode === 403 ? 403 : 400, "invalid_request_error", "impersonation_failed", e.message);
        throw e;
      });
      if (!res.ok) throw new ApiError(res.status, "invalid_request_error", "impersonation_failed", "Impersonation was refused.");
      audit(db, { action: "user.impersonate_start", actorUserId: actor.userId, targetType: "user", targetId: target.id, ip: actor.ip, userAgent: actor.userAgent });
      return res;
    })
    .get("/api/dev/settings", async ({ request }) => {
      await deps.requireSuperAdmin(request);
      return jsonResponse({ items: settingsView(runtime) });
    })
    .put("/api/dev/settings/:key", async ({ request, params }) => {
      const actor = await actorOf(request);
      const { value } = parse(SettingValueBodySchema, await bodyOf(request), "body");
      return settingsCall(() => updateSetting(runtime, store, params.key, value, actor));
    })
    .delete("/api/dev/settings/:key", async ({ request, params }) => {
      const actor = await actorOf(request);
      return settingsCall(() => unsetSetting(runtime, store, params.key, actor));
    })
    .get("/api/dev/audit-log", async ({ request }) => {
      await deps.requireSuperAdmin(request);
      const { cursor, limit, action, actor } = parse(DevAuditQuerySchema, queryOf(request), "query");
      return jsonResponse(listAudit(db, { cursor, limit, action: action as AuditAction | undefined, actorUserId: actor }));
    })
    .get("/api/dev/logs", async ({ request }) => {
      await deps.requireSuperAdmin(request);
      return jsonResponse(logs.list(parse(DevLogsQuerySchema, queryOf(request), "query")));
    });
};
