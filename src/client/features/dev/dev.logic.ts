import type { DevSetting, LogLevel, SettingSource } from "./dev.types";
import { queryString } from "./dev.api";

const SECOND = 1000;
const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;

/** Uptime as "3d 4h 12m", "4h 12m 05s", "12m 05s" or "5s": the two or three most significant units. */
export function formatUptime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(s / DAY);
  const h = Math.floor((s % DAY) / HOUR);
  const m = Math.floor((s % HOUR) / MINUTE);
  const sec = s % MINUTE;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${pad(m)}m ${pad(sec)}s`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

/** Server uptime now, extrapolated from the value fetched at `fetchedAt` (ms epoch). */
export const liveUptime = (uptimeSec: number, fetchedAt: number, now: number): number => uptimeSec + Math.max(0, now - fetchedAt) / SECOND;

/** "3 minutes ago" / "in 2 hours" in `locale`; falls back to seconds below one minute. */
export function relativeTime(ts: string | number, now: number, locale: string): string {
  const diffSec = Math.round((new Date(ts).getTime() - now) / SECOND);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(diffSec);
  if (abs < MINUTE) return rtf.format(diffSec, "second");
  if (abs < HOUR) return rtf.format(Math.round(diffSec / MINUTE), "minute");
  if (abs < DAY) return rtf.format(Math.round(diffSec / HOUR), "hour");
  return rtf.format(Math.round(diffSec / DAY), "day");
}

/** Pages of a cursor query flattened into one list; an id seen twice (a row inserted between fetches) keeps its first place. */
export function flattenPages<T>(pages: ReadonlyArray<{ items: readonly T[] }> | undefined, keyOf: (item: T) => string | number): T[] {
  const seen = new Set<string | number>();
  const out: T[] = [];
  for (const page of pages ?? []) {
    for (const item of page.items) {
      const k = keyOf(item);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
  }
  return out;
}

/** Union of two id-keyed lists, newest (highest id) first, capped at `cap`; used for live tail and "load older". */
export function mergeById<T extends { id: number }>(current: readonly T[], incoming: readonly T[], cap: number): T[] {
  const byId = new Map<number, T>();
  for (const item of current) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.id - a.id).slice(0, cap);
}

/** Query string for GET /api/dev/logs; empty filters are left out. */
export const logsQuery = (f: { level?: LogLevel; q?: string; cursor?: number | null; limit?: number }): string =>
  queryString({ level: f.level, q: f.q?.trim() || undefined, cursor: f.cursor ?? undefined, limit: f.limit });

// --- settings -----------------------------------------------------------------

/** Enum choices per setting key. The settings view does not carry them, so they mirror src/server/config/defs.*.ts. */
export const ENUM_OPTIONS: Record<string, readonly string[]> = {
  nodeEnv: ["development", "production", "test"],
  logLevel: ["trace", "debug", "info", "warn", "error", "silent"],
  logFormat: ["pretty", "json"],
  claimMode: ["auto", "owner-email", "token", "first-login"],
};

export type InputKind = "bool" | "number" | "enum" | "secret" | "text";

/** Which control a setting gets. */
export function settingInputKind(s: Pick<DevSetting, "key" | "type" | "secret">): InputKind {
  if (s.secret) return "secret";
  if (s.type === "boolean") return "bool";
  if (s.type === "integer") return "number";
  if (s.type === "enum" && ENUM_OPTIONS[s.key]) return "enum";
  return "text";
}

const EMPTY_MARKERS = new Set(["(unset)", "(empty)"]);

/** The editable text a setting starts from: markers become "", a secret always starts blank (its value never reaches the client). */
export function settingBaseline(s: Pick<DevSetting, "value" | "secret">): string {
  if (s.secret || EMPTY_MARKERS.has(s.value)) return "";
  return s.value;
}

/** True when the draft differs from what is stored; a blank secret draft means "unchanged". */
export function isSettingDirty(s: Pick<DevSetting, "value" | "secret">, draft: string): boolean {
  return s.secret ? draft.length > 0 : draft !== settingBaseline(s);
}

/** Text the server reports for a value fixed outside the database, e.g. "flag --port" or "PORT". */
export const sourceLabel = (s: SettingSource): string => (s.kind === "flag" ? `flag ${s.detail}` : s.kind === "db" ? "db" : s.detail || s.kind);

/** First matching group wins; the order below is the order sections appear in. */
const GROUPS: ReadonlyArray<readonly [string, RegExp]> = [
  ["server", /^(port|host|baseUrl|trustProxy|idleTimeoutSec|nodeEnv|corsOrigins|trustedOrigins)$/],
  ["storage", /^(dataDir|dbPath|assetsDir)$/],
  ["logging", /^log[A-Z]/],
  ["voice", /^(tts|assets|modelBaseUrls|defaultTtsLang)/],
  ["mail", /^smtp/],
  ["setup", /^(setup|claimMode|ownerEmail)/],
  ["auth", /^(betterAuthSecret|google|disableSignup|requireApproval|rateLimitEnabled)/],
  ["app", /^(appName|defaultLocale)$/],
];
export const GROUP_ORDER = [...GROUPS.map(([g]) => g), "other"] as const;

export const settingGroup = (key: string): string => GROUPS.find(([, re]) => re.test(key))?.[0] ?? "other";

/** Settings matching the search text (key, env name, description) and optional group, grouped in display order; empty groups dropped. */
export function groupSettings(items: readonly DevSetting[], search: string, group: string | null): Array<[string, DevSetting[]]> {
  const needle = search.trim().toLowerCase();
  const hit = (s: DevSetting) => !needle || `${s.key} ${s.env} ${s.description}`.toLowerCase().includes(needle);
  const buckets = new Map<string, DevSetting[]>();
  for (const s of items) {
    const g = settingGroup(s.key);
    if ((group && g !== group) || !hit(s)) continue;
    buckets.set(g, [...(buckets.get(g) ?? []), s]);
  }
  return GROUP_ORDER.flatMap((g) => (buckets.has(g) ? [[g, buckets.get(g) as DevSetting[]] as [string, DevSetting[]]] : []));
}

/** Initials for an avatar: first letters of the first two words of the name, else of the email. */
export function initials(name: string, email: string): string {
  const words = (name.trim() || email.split("@")[0] || "?").split(/\s+/).slice(0, 2);
  return words.map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
}

// --- audit --------------------------------------------------------------------

/** Mirrors `AuditAction` in src/server/audit/audit.service.ts; unknown future actions still render, just unfiltered. */
export const AUDIT_ACTIONS = [
  "instance.claimed", "user.create", "user.password_reset", "user.role_change", "user.ban", "user.unban", "user.delete", "user.approve", "user.reject", "user.impersonate_start", "user.impersonate_stop",
  "settings.update", "settings.unset", "secret.rotate", "apikey.create", "apikey.revoke",
] as const;

/** Badge tone of an audit action: destructive ones red, account ones accent, settings and secrets green, the rest neutral. */
export function auditTone(action: string): "neutral" | "accent" | "success" | "danger" {
  if (/\.(delete|ban|revoke|reject)$/.test(action)) return "danger";
  if (action.startsWith("user.") || action === "instance.claimed") return "accent";
  if (action.startsWith("settings.") || action === "secret.rotate") return "success";
  return "neutral";
}

/** i18n key segment of an audit action ("user.ban" -> "user_ban"); i18next would read the dot as nesting. */
export const auditActionKey = (action: string): string => action.replace(".", "_");
