import { expect, test } from "bun:test";
import { createLogger } from ".";
import { LogRing } from "./ring";

test("ring keeps only the newest N records with monotonic ids", () => {
  const ring = new LogRing(3);
  const log = createLogger({ level: "info", format: "json", write: () => {}, ring });
  for (let i = 1; i <= 5; i++) log.info(`m${i}`);
  const { items } = ring.list();
  expect(items.map((r) => r.msg)).toEqual(["m5", "m4", "m3"]);
  expect(items.map((r) => r.id)).toEqual([5, 4, 3]);
});

test("ring stores redacted fields and respects the logger level", () => {
  const ring = new LogRing();
  const log = createLogger({ level: "info", format: "json", write: () => {}, ring }, { token: "base-secret" });
  log.info("login", { userId: "u1", apiKey: "ngm_abc", password: "hunter2" });
  log.debug("hidden");
  const { items } = ring.list();
  expect(items).toHaveLength(1);
  expect(items[0]?.fields).toEqual({ token: "[redacted]", userId: "u1", apiKey: "[redacted]", password: "[redacted]" });
  expect(JSON.stringify(ring.list())).not.toMatch(/ngm_abc|hunter2|base-secret/);
});

test("list clamps the limit and pages without gaps", () => {
  const ring = new LogRing();
  for (let i = 0; i < 250; i++) ring.push("info", `m${i}`, {});
  const seen: number[] = [];
  let cursor: number | undefined;
  do {
    const page = ring.list({ cursor, limit: 5000 });
    expect(page.items.length).toBeLessThanOrEqual(100);
    seen.push(...page.items.map((r) => r.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  expect(seen).toHaveLength(250);
  expect(new Set(seen).size).toBe(250);
});
