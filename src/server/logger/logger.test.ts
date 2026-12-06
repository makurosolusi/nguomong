import { expect, test } from "bun:test";
import { createLogger } from "./index";

function collect(level: "debug" | "info" | "warn" | "silent", format: "json" | "pretty") {
  const lines: string[] = [];
  return { lines, log: createLogger({ level, format, write: (l) => lines.push(l) }) };
}

test("json lines carry level, msg, child fields and filter below the level", () => {
  const { lines, log } = collect("info", "json");
  const child = log.child({ requestId: "r1" });
  child.debug("hidden");
  child.info("hello", { n: 2 });
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0] as string)).toMatchObject({ level: "info", msg: "hello", requestId: "r1", n: 2 });
});

test("secret-looking fields are redacted", () => {
  const { lines, log } = collect("info", "json");
  log.info("x", { apiKey: "sk-123", authorization: "Bearer abc", ok: "fine" });
  expect(lines[0]).not.toContain("sk-123");
  expect(lines[0]).not.toContain("abc");
  expect(lines[0]).toContain("fine");
});

test("pretty format is one readable line; silent drops everything", () => {
  const p = collect("info", "pretty");
  p.log.warn("slow", { ms: 12, path: "/v1/x" });
  expect(p.lines[0]).toMatch(/^\d\d:\d\d:\d\d WARN\s+slow ms=12 path=\/v1\/x$/);
  const s = collect("silent", "json");
  s.log.error("nope");
  expect(s.lines).toHaveLength(0);
});
