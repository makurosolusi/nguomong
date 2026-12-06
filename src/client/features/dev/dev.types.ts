import type { AssetsView, EngineView } from "../../../shared/ops.schema";
import type { Role } from "../../../shared/roles";

/** Response shapes of /api/dev/* (see src/server/routes/dev.route.ts); dates arrive as ISO strings. */
export interface DevInfo {
  version: string;
  commit: string | null;
  buildDate: string | null;
  bun: string;
  platform: string;
  arch: string;
  uptimeSec: number;
  mode: string;
  dataDir: string;
  db: { path: string; sizeBytes: number | null };
  assets: AssetsView;
  engine: EngineView;
  configSources: Record<string, number>;
  smtp: { configured: boolean; noticeKey: string | null };
  instance: { state: string; ownerUserId: string | null; ownerName: string | null; ownerEmail: string | null; claimMethod: string | null; claimedAt: string | number | null } | null;
}

export interface DevUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  banned: boolean | null;
  createdAt: string | number;
}

export type SourceKind = "flag" | "env" | "envfile" | "autoenv" | "db" | "default";
export interface SettingSource {
  kind: SourceKind;
  detail: string;
}

export interface DevSetting {
  key: string;
  env: string;
  description: string;
  type: "integer" | "string" | "boolean" | "list" | "enum" | "map";
  /** Effective value; "****" for secrets, "(unset)" / "(empty)" for nothing. */
  value: string;
  secret: boolean;
  source: SettingSource;
  lockedBy: SettingSource | null;
  restartRequired: boolean;
  editable: boolean;
  scope: "boot" | "runtime";
}

export interface AuditItem {
  id: number;
  createdAt: string | number;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
  userAgent: string | null;
  data: unknown;
  actorName: string | null;
  actorEmail: string | null;
  targetName: string | null;
  targetEmail: string | null;
}

export const LOG_LEVELS = ["trace", "debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export interface LogItem {
  id: number;
  time: string;
  level: LogLevel;
  msg: string;
  fields: Record<string, unknown>;
}

export interface Page<T, C = number> {
  items: T[];
  nextCursor: C | null;
}
