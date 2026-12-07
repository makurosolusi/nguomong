import { and, asc, desc, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { approvalOrApproved } from "../../shared/approval";
import { ROLES, type Role } from "../../shared/roles";
import type { AdminStats, AdminUser, UsageQuery, UserListQuery } from "../../shared/admin.schema";
import type { OffsetPage } from "../../shared/page.schema";
import type { AppDb } from "../db";
import { apiUsageDaily, user } from "../db/schema";
import { usageForUser, usageSummary, utcDay, type DayRange } from "../usage";
import { roleOrUser } from "./policy";

const DAY_MS = 86_400_000;
const RANGE_DAYS = { today: 1, "7d": 7, "30d": 30, "90d": 90 } as const;

/** Inclusive UTC day range ending today. */
export function rangeOf(range: UsageQuery["range"], now = new Date()): DayRange {
  return { from: utcDay(new Date(now.getTime() - (RANGE_DAYS[range] - 1) * DAY_MS)), to: utcDay(now) };
}

/** `%`, `_` and the escape char itself are literal in a LIKE pattern. */
const likeLiteral = (s: string) => s.replace(/[\\%_]/g, "\\$&");

const NOT_BANNED = sql`coalesce(${user.banned}, 0) = 0`;
const SORT_COLUMNS = { createdAt: user.createdAt, name: user.name, email: user.email, role: user.role } as const;

const toAdminUser = (u: typeof user.$inferSelect): AdminUser => ({
  id: u.id, name: u.name, email: u.email, image: u.image, role: roleOrUser(u.role), approvalStatus: approvalOrApproved(u.approvalStatus), emailVerified: u.emailVerified,
  banned: u.banned === true, banReason: u.banReason, banExpires: u.banExpires?.getTime() ?? null, createdAt: u.createdAt.getTime(),
});

/** Filtered, sorted page of users; ties break on id so paging is stable. */
export function listUsers(db: AppDb, q: UserListQuery): OffsetPage<AdminUser> {
  const where: SQL[] = [];
  if (q.search) {
    const pattern = `%${likeLiteral(q.search.toLowerCase())}%`;
    where.push(sql`(lower(${user.name}) like ${pattern} escape '\\' or lower(${user.email}) like ${pattern} escape '\\')`);
  }
  if (q.role) where.push(q.role === "user" ? sql`(${user.role} is null or ${user.role} = 'user')` : eq(user.role, q.role));
  if (q.banned !== undefined) where.push(q.banned ? eq(user.banned, true) : NOT_BANNED);
  if (q.approval) where.push(q.approval === "pending" ? sql`${user.approvalStatus} = 'pending' and ${NOT_BANNED}` : eq(user.approvalStatus, "approved"));
  const cond = and(...where);
  const dir = q.order === "asc" ? asc : desc;
  const total = db.select({ n: sql<number>`count(*)` }).from(user).where(cond).get()?.n ?? 0;
  const rows = db.select().from(user).where(cond).orderBy(dir(SORT_COLUMNS[q.sort]), asc(user.id)).limit(q.limit).offset(q.offset).all();
  return { items: rows.map(toAdminUser), total, limit: q.limit, offset: q.offset };
}

/** Account and usage aggregates: one query over `user`, one over `api_usage_daily`. */
export function adminStats(db: AppDb, now = new Date()): AdminStats {
  const byRole = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Role, number>;
  let banned = 0;
  let total = 0;
  const groups = db.select({ role: user.role, banned: user.banned, n: sql<number>`count(*)` }).from(user).groupBy(user.role, user.banned).all();
  for (const g of groups) {
    byRole[roleOrUser(g.role)] += g.n;
    total += g.n;
    if (g.banned) banned += g.n;
  }
  const pendingCount = db.select({ n: sql<number>`count(*)` }).from(user).where(and(eq(user.approvalStatus, "pending"), NOT_BANNED)).get()?.n ?? 0;
  const today = utcDay(now);
  const since = rangeOf("7d", now).from;
  const sums = (from: string) => ({
    requests: sql<number>`coalesce(sum(case when ${apiUsageDaily.day} >= ${from} then ${apiUsageDaily.requests} end), 0)`,
    chars: sql<number>`coalesce(sum(case when ${apiUsageDaily.day} >= ${from} then ${apiUsageDaily.chars} end), 0)`,
    audioMs: sql<number>`coalesce(sum(case when ${apiUsageDaily.day} >= ${from} then ${apiUsageDaily.audioMs} end), 0)`,
  });
  const t = sums(today);
  const w = sums(since);
  const r = db.select({
    tr: t.requests, tc: t.chars, ta: t.audioMs, wr: w.requests, wc: w.chars, wa: w.audioMs,
  }).from(apiUsageDaily).where(and(gte(apiUsageDaily.day, since), lte(apiUsageDaily.day, today))).get();
  return {
    users: { total, byRole, banned },
    pendingCount,
    usage: {
      today: { requests: r?.tr ?? 0, chars: r?.tc ?? 0, audioMs: r?.ta ?? 0 },
      last7d: { requests: r?.wr ?? 0, chars: r?.wc ?? 0, audioMs: r?.wa ?? 0 },
    },
  };
}

/** One user's own daily rows with the total row count for paging. */
export function myUsage(db: AppDb, userId: string, q: UsageQuery) {
  const range = rangeOf(q.range);
  const total = db.select({ n: sql<number>`count(*)` }).from(apiUsageDaily)
    .where(and(eq(apiUsageDaily.userId, userId), gte(apiUsageDaily.day, range.from), lte(apiUsageDaily.day, range.to))).get()?.n ?? 0;
  return { items: usageForUser(db, userId, range, q), total, limit: q.limit, offset: q.offset };
}

/** Per-user totals joined with name/email in one extra query (no per-row lookups). */
export function adminUsage(db: AppDb, q: UsageQuery) {
  const range = rangeOf(q.range);
  const rows = usageSummary(db, range, q);
  const ids = rows.flatMap((r) => (r.userId ? [r.userId] : []));
  const names = new Map(ids.length ? db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(inArray(user.id, ids)).all().map((u) => [u.id, u]) : []);
  const total = db.select({ n: sql<number>`count(distinct coalesce(${apiUsageDaily.userId}, ''))` }).from(apiUsageDaily)
    .where(and(gte(apiUsageDaily.day, range.from), lte(apiUsageDaily.day, range.to))).get()?.n ?? 0;
  const items = rows.map((r) => ({ ...r, name: names.get(r.userId ?? "")?.name ?? null, email: names.get(r.userId ?? "")?.email ?? null }));
  return { items, total, limit: q.limit, offset: q.offset };
}
