import { describe, expect, test } from "bun:test";
import { tempDb } from "../app.fixtures";
import { schema } from "../db";
import { MAX_PAGE_LIMIT, recordUsage, UsageBuffer, usageForUser, usageSummary } from ".";

const rowsOf = (db: ReturnType<typeof tempDb>) => db.$client.query("SELECT * FROM api_usage_daily ORDER BY day, subject").all() as Record<string, unknown>[];
const R = { from: "2026-01-01", to: "2026-12-31" };
const dayN = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10);

describe("recordUsage", () => {
  test("upsert accumulates per (day, subject) and keeps days and subjects apart", () => {
    const db = tempDb(["u1"]);
    const e = { day: "2026-03-01", subject: "key:a", userId: "u1", chars: 10, audioMs: 500, error: false };
    recordUsage(db, e);
    recordUsage(db, { ...e, chars: 5, audioMs: 100, error: true });
    recordUsage(db, { ...e, day: "2026-03-02" });
    recordUsage(db, { ...e, subject: "config:0", userId: null });
    expect(rowsOf(db)).toEqual([
      { day: "2026-03-01", subject: "config:0", user_id: null, requests: 1, chars: 10, audio_ms: 500, errors: 0 },
      { day: "2026-03-01", subject: "key:a", user_id: "u1", requests: 2, chars: 15, audio_ms: 600, errors: 1 },
      { day: "2026-03-02", subject: "key:a", user_id: "u1", requests: 1, chars: 10, audio_ms: 500, errors: 0 },
    ]);
  });
});

describe("UsageBuffer", () => {
  test("nothing is written until flush; flush merges many requests into one upsert", () => {
    const db = tempDb(["u1"]);
    const buf = new UsageBuffer(db);
    for (let i = 0; i < 50; i++) buf.record({ day: "2026-03-01", subject: "key:a", userId: "u1", chars: 2, audioMs: 10, error: i === 0 });
    expect(rowsOf(db)).toEqual([]);
    buf.flush();
    expect(rowsOf(db)).toEqual([{ day: "2026-03-01", subject: "key:a", user_id: "u1", requests: 50, chars: 100, audio_ms: 500, errors: 1 }]);
    buf.flush(); // empty buffer: no-op, no double count
    expect(rowsOf(db)[0]?.requests).toBe(50);
  });

  test("the timer flushes on its interval and stop() flushes the remainder (shutdown)", async () => {
    const db = tempDb();
    const buf = new UsageBuffer(db);
    buf.start(10);
    buf.record({ subject: "config:0", userId: null, chars: 1, audioMs: 0, error: false });
    await Bun.sleep(60);
    expect(rowsOf(db)).toHaveLength(1);
    buf.record({ subject: "config:0", userId: null, chars: 1, audioMs: 0, error: false });
    buf.stop();
    expect(rowsOf(db)[0]).toMatchObject({ requests: 2, chars: 2 });
  });

  test("a failed flush keeps the rows for the next attempt", () => {
    const db = tempDb();
    const buf = new UsageBuffer(db);
    buf.record({ subject: "key:a", userId: "ghost", chars: 1, audioMs: 0, error: false }); // FK violation: no such user yet
    expect(() => buf.flush()).toThrow(/usage flush failed/);
    expect(rowsOf(db)).toEqual([]);
    db.insert(schema.user).values({ id: "ghost", name: "g", email: "g@example.test" }).run();
    buf.flush();
    expect(rowsOf(db)[0]).toMatchObject({ requests: 1, chars: 1 });
  });
});

describe("queries", () => {
  const seed = () => {
    const db = tempDb(["u1", "u2"]);
    for (let d = 1; d <= 120; d++) recordUsage(db, { day: dayN(d), subject: "key:a", userId: "u1", chars: d, audioMs: 0, error: false });
    recordUsage(db, { day: dayN(1), subject: "key:b", userId: "u2", chars: 1000, audioMs: 0, error: false });
    recordUsage(db, { day: dayN(1), subject: "config:0", userId: null, chars: 7, audioMs: 0, error: false });
    return db;
  };

  test("usageForUser filters by user and range, newest first, and clamps limit to 1..100 and offset to 0", () => {
    const db = seed();
    const all = usageForUser(db, "u1", R, { limit: 1_000_000 });
    expect(all).toHaveLength(MAX_PAGE_LIMIT);
    expect(all.every((r) => r.userId === "u1")).toBe(true);
    expect(all[0]!.day > all[1]!.day).toBe(true);
    expect(usageForUser(db, "u1", R, { limit: 0 })).toHaveLength(1);
    expect(usageForUser(db, "u1", R, { limit: -5, offset: -9 })).toHaveLength(1);
    expect(usageForUser(db, "u1", R, { limit: 100, offset: 100 })).toHaveLength(20);
    expect(usageForUser(db, "u1", { from: "2027-01-01", to: "2027-12-31" })).toEqual([]);
    expect(usageForUser(db, "u1", { from: dayN(1), to: dayN(1) })).toHaveLength(1); // range bounds are inclusive
  });

  test("usageSummary totals per user, heaviest first, unowned grouped under null, paged", () => {
    const db = seed();
    const s = usageSummary(db, R);
    expect(s.map((r) => r.userId)).toEqual(["u1", "u2", null]);
    expect(s[0]).toMatchObject({ requests: 120, chars: (120 * 121) / 2 });
    expect(usageSummary(db, R, { limit: 1 })).toHaveLength(1);
    expect(usageSummary(db, R, { limit: 1, offset: 2 })[0]?.userId).toBeNull();
    expect(usageSummary(db, R, { limit: 500 }).length).toBeLessThanOrEqual(MAX_PAGE_LIMIT);
  });
});
