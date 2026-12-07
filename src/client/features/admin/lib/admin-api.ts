import { z } from "zod";
import {
  AdminStatsSchema, AdminUsagePageSchema, AdminUserPageSchema,
  type BanBody, type CreateUserBody, type RejectBody, type UsageQuery,
} from "../../../../shared/admin.schema";
import { ApiErrorBodySchema } from "../../../../shared/ops.schema";
import { ROLES } from "../../../../shared/roles";

/** A failed `/api/admin/*` call; `message` is the server's own text when it sent one. */
export class AdminApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null) {
    super(message);
    this.name = "AdminApiError";
  }
}

const CreatedUserSchema = z.object({ id: z.string(), email: z.string(), name: z.string(), role: z.enum(ROLES) });
const OkSchema = z.object({ ok: z.literal(true) });

async function call<S extends z.ZodType>(method: string, path: string, schema: S, body?: unknown): Promise<z.output<S>> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = ApiErrorBodySchema.safeParse(json);
    throw new AdminApiError(err.success ? err.data.error.message : `${method} ${path} failed with status ${res.status}`, res.status, err.success ? err.data.error.code : null);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AdminApiError(`${method} ${path} returned an unexpected shape: ${parsed.error.message}`, res.status, null);
  return parsed.data;
}

const withQuery = (path: string, q: Record<string, string | undefined>) =>
  `${path}?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => e[1] !== undefined))}`;
const userPath = (id: string) => `/api/admin/users/${encodeURIComponent(id)}`;

export interface UsageParams { range: UsageQuery["range"]; limit: number; offset: number }

export const adminApi = {
  stats: () => call("GET", "/api/admin/stats", AdminStatsSchema),
  users: (q: Record<string, string | undefined>) => call("GET", withQuery("/api/admin/users", q), AdminUserPageSchema),
  usage: (q: UsageParams) => call("GET", withQuery("/api/admin/usage", { range: q.range, limit: String(q.limit), offset: String(q.offset) }), AdminUsagePageSchema),
  createUser: (body: CreateUserBody) => call("POST", "/api/admin/users", CreatedUserSchema, body),
  ban: (id: string, body: BanBody) => call("POST", `${userPath(id)}/ban`, OkSchema, body),
  approve: (id: string) => call("POST", `${userPath(id)}/approve`, OkSchema, {}),
  reject: (id: string, body: RejectBody) => call("POST", `${userPath(id)}/reject`, OkSchema, body),
  unban: (id: string) => call("POST", `${userPath(id)}/unban`, OkSchema, {}),
  remove: (id: string) => call("DELETE", userPath(id), OkSchema),
};
