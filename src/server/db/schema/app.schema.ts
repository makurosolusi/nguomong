import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth.schema";

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/** Runtime-editable config overrides (DB layer of the config precedence). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

/** Single-row claim state machine: unclaimed -> claiming(lease) -> claimed. Row is created by `ensureInstanceRow()`. */
export const instanceState = sqliteTable(
  "instance_state",
  {
    id: integer("id").primaryKey(),
    state: text("state").notNull().default("unclaimed"),
    leaseId: text("lease_id"),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    tokenHash: text("token_hash"),
    tokenExpiresAt: integer("token_expires_at", { mode: "timestamp_ms" }),
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    claimMethod: text("claim_method"),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
    wizardJson: text("wizard_json").notNull().default("{}"),
  },
  (t) => [
    check("instance_state_singleton", sql`${t.id} = 1`),
    check("instance_state_state", sql`${t.state} IN ('unclaimed', 'claiming', 'claimed')`),
  ],
);

/** Browser sessions that exchanged the setup token (cookie holds the secret; only its hash is stored). */
export const claimSession = sqliteTable(
  "claim_session",
  {
    idHash: text("id_hash").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
  },
  (t) => [index("claim_session_expires_idx").on(t.expiresAt)],
);

/** Append-only admin/dev action log; keyset-paged by `id < cursor`. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    dataJson: text("data_json"),
  },
  (t) => [
    index("audit_log_action_idx").on(t.action, t.id),
    index("audit_log_actor_idx").on(t.actorUserId, t.id),
  ],
);

/** Per-day usage counters; `subject` is `key:<id>`, `session:<uid>` or `config:<n>`. */
export const apiUsageDaily = sqliteTable(
  "api_usage_daily",
  {
    day: text("day").notNull(),
    subject: text("subject").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    requests: integer("requests").notNull().default(0),
    chars: integer("chars").notNull().default(0),
    audioMs: integer("audio_ms").notNull().default(0),
    errors: integer("errors").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.subject] }), index("api_usage_user_day_idx").on(t.userId, t.day)],
);
