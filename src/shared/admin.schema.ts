import { z } from "zod";
import { APPROVAL_STATUSES } from "./approval";
import { ROLES } from "./roles";
import { OffsetPageQuerySchema, offsetPageSchema } from "./page.schema";

export const USAGE_RANGES = ["today", "7d", "30d", "90d"] as const;
export const USER_SORTS = ["createdAt", "name", "email", "role"] as const;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_BAN_DAYS = 3650;

/** `?range&limit&offset` of `/api/me/usage` and `/api/admin/usage`. */
export const UsageQuerySchema = OffsetPageQuerySchema.extend({ range: z.enum(USAGE_RANGES).default("7d") });
export type UsageQuery = z.infer<typeof UsageQuerySchema>;

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

/** `GET /api/admin/users` query. */
export const UserListQuerySchema = OffsetPageQuerySchema.extend({
  search: z.string().trim().max(MAX_SEARCH_LENGTH).optional(),
  role: z.enum(ROLES).optional(),
  banned: bool.optional(),
  /** `pending` = waiting for a decision (rejected accounts, which are banned, are not listed here). */
  approval: z.enum(APPROVAL_STATUSES).optional(),
  sort: z.enum(USER_SORTS).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
});
export type UserListQuery = z.infer<typeof UserListQuerySchema>;

export const AdminUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: z.enum(ROLES),
  approvalStatus: z.enum(APPROVAL_STATUSES),
  emailVerified: z.boolean(),
  banned: z.boolean(),
  banReason: z.string().nullable(),
  banExpires: z.number().nullable(),
  createdAt: z.number(),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;
export const AdminUserPageSchema = offsetPageSchema(AdminUserSchema);

/** `POST /api/admin/users/:id/ban` body. */
export const BanBodySchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
  expiresInDays: z.number().int().min(1).max(MAX_BAN_DAYS).optional(),
});
export type BanBody = z.infer<typeof BanBodySchema>;

/** `POST /api/admin/users/:id/reject` body. */
export const RejectBodySchema = z.object({ reason: z.string().trim().min(1).max(500).optional() });
export type RejectBody = z.infer<typeof RejectBodySchema>;

/** `POST /api/admin/users` body. `role` other than `user` needs a super_admin. */
export const CreateUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(128),
  role: z.enum(ROLES).default("user"),
});
export type CreateUserBody = z.infer<typeof CreateUserBodySchema>;

const usageTotals = { requests: z.number(), chars: z.number(), audioMs: z.number() };

/** `GET /api/admin/stats`. */
export const AdminStatsSchema = z.object({
  users: z.object({ total: z.number(), byRole: z.record(z.enum(ROLES), z.number()), banned: z.number() }),
  /** Accounts waiting for approval (pending and not rejected). */
  pendingCount: z.number(),
  usage: z.object({ today: z.object(usageTotals), last7d: z.object(usageTotals) }),
});
export type AdminStats = z.infer<typeof AdminStatsSchema>;

export const AdminUsageRowSchema = z.object({
  userId: z.string().nullable(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  ...usageTotals,
  errors: z.number(),
});
export const AdminUsagePageSchema = offsetPageSchema(AdminUsageRowSchema);
