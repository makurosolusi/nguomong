import { z } from "zod";
import { ROLES } from "./roles";

/** Request shapes of the /api/dev/* endpoints. Query values arrive as strings, hence `coerce`. */
const cursor = z.coerce.number().int().positive().optional();
const limit = z.coerce.number().int().min(1).max(100).optional();

export const RoleChangeBodySchema = z.object({ role: z.enum(ROLES) });
export const SettingValueBodySchema = z.object({ value: z.string() });

export const DevUsersQuerySchema = z.object({ cursor: z.string().min(1).optional(), limit });
export const DevAuditQuerySchema = z.object({ cursor, limit, action: z.string().min(1).optional(), actor: z.string().min(1).optional() });
export const DevLogsQuerySchema = z.object({
  cursor,
  limit,
  level: z.enum(["trace", "debug", "info", "warn", "error"]).optional(),
  q: z.string().min(1).max(200).optional(),
});

/** i18n key of the notice /dev shows while mail is only written to the log. */
export const SMTP_NOTICE_KEY = "dev.smtpNotConfigured";
