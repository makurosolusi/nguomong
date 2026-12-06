import { describe, expect, test } from "bun:test";
import { canConfirm } from "../confirm-dialog";
import { cn } from "./cn";
import { initialTableState, hasActiveQuery, tableReducer } from "./data-table.logic";
import { clampPage, pageCount, pageWindow, rowRange } from "./pagination.logic";
import { scorePassword } from "./password-strength.logic";
import { debounce } from "./use-debounced-callback";

describe("cn", () => {
  test("merges conflicting tailwind classes, last wins, and drops falsy values", () => {
    expect(cn("px-2 py-1", false, "px-4")).toBe("py-1 px-4");
    expect(cn("text-sm", undefined, ["font-bold"])).toBe("text-sm font-bold");
  });
});

describe("pagination math", () => {
  test("pageCount is at least 1 and rounds up", () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(41, 20)).toBe(3);
    expect(pageCount(40, 20)).toBe(2);
  });
  test("clampPage keeps the page inside 1..count", () => {
    expect(clampPage(9, 3)).toBe(3);
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(Number.NaN, 3)).toBe(1);
  });
  test("rowRange is 1-based inclusive and zero for empty", () => {
    expect(rowRange(1, 20, 0)).toEqual({ from: 0, to: 0 });
    expect(rowRange(3, 20, 47)).toEqual({ from: 41, to: 47 });
    expect(rowRange(1, 10, 47)).toEqual({ from: 1, to: 10 });
  });
  test("pageWindow lists every page when few, otherwise collapses with gaps at a constant length", () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 5, "gap", 20]);
    expect(pageWindow(10, 20)).toEqual([1, "gap", 9, 10, 11, "gap", 20]);
    expect(pageWindow(20, 20)).toEqual([1, "gap", 16, 17, 18, 19, 20]);
    for (const p of [1, 4, 10, 17, 20]) expect(pageWindow(p, 20)).toHaveLength(7);
  });
});

describe("table reducer", () => {
  const base = initialTableState({ page: 4, pageSize: 10 });
  test("sort cycles asc -> desc -> none and resets the page", () => {
    const a = tableReducer(base, { type: "sort", id: "name" });
    expect(a.sort).toEqual({ id: "name", dir: "asc" });
    expect(a.page).toBe(1);
    const d = tableReducer(a, { type: "sort", id: "name" });
    expect(d.sort).toEqual({ id: "name", dir: "desc" });
    expect(tableReducer(d, { type: "sort", id: "name" }).sort).toBeNull();
    expect(tableReducer(d, { type: "sort", id: "email" }).sort).toEqual({ id: "email", dir: "asc" });
  });
  test("search, filter and page size return to page 1; filter null removes the key", () => {
    expect(tableReducer(base, { type: "search", search: "ana" })).toMatchObject({ search: "ana", page: 1 });
    expect(tableReducer(base, { type: "pageSize", pageSize: 50 })).toMatchObject({ pageSize: 50, page: 1 });
    const f = tableReducer(base, { type: "filter", id: "role", value: "admin" });
    expect(f.filters).toEqual({ role: "admin" });
    expect(tableReducer(f, { type: "filter", id: "role", value: null }).filters).toEqual({});
  });
  test("an unchanged search keeps the same state object (no refetch)", () => {
    expect(tableReducer(base, { type: "search", search: "" })).toBe(base);
  });
  test("clamp pulls a page past the end back, and leaves a valid page alone", () => {
    expect(tableReducer(base, { type: "clamp", total: 25 }).page).toBe(3);
    expect(tableReducer(base, { type: "clamp", total: 100 })).toBe(base);
  });
  test("reset keeps the page size; hasActiveQuery sees search and filters", () => {
    const dirty = tableReducer(tableReducer(base, { type: "search", search: "x" }), { type: "filter", id: "r", value: "1" });
    expect(hasActiveQuery(dirty)).toBe(true);
    const clean = tableReducer(dirty, { type: "reset" });
    expect(clean).toEqual(initialTableState({ pageSize: 10 }));
    expect(hasActiveQuery(clean)).toBe(false);
  });
});

describe("password strength", () => {
  test("scores empty, short and common passwords low", () => {
    expect(scorePassword("")).toBe(0);
    expect(scorePassword("abc")).toBeLessThanOrEqual(1);
    expect(scorePassword("password123456")).toBeLessThanOrEqual(1);
    expect(scorePassword("aaaaaaaaaaaaaaaa")).toBeLessThanOrEqual(1);
  });
  test("rewards length and variety", () => {
    expect(scorePassword("Tr0ub4dor&3x")).toBeGreaterThanOrEqual(3);
    expect(scorePassword("correct-Horse-battery-9-staple")).toBe(4);
    expect(scorePassword("Abcdefg1")).toBeLessThan(scorePassword("Abcdefg1hijkl!Z9"));
  });
});

describe("typed confirmation", () => {
  test("requires the exact text when set, never while pending", () => {
    expect(canConfirm("", undefined, false)).toBe(true);
    expect(canConfirm("a@b.c", "a@b.c", false)).toBe(true);
    expect(canConfirm("A@b.c", "a@b.c", false)).toBe(false);
    expect(canConfirm("", "a@b.c", false)).toBe(false);
    expect(canConfirm("a@b.c", "a@b.c", true)).toBe(false);
  });
});

describe("debounce", () => {
  test("collapses rapid calls into one with the last arguments, and cancel drops it", async () => {
    const seen: string[] = [];
    const d = debounce((v: string) => seen.push(v), 20);
    d("a");
    d("b");
    d("c");
    expect(seen).toEqual([]);
    await Bun.sleep(50);
    expect(seen).toEqual(["c"]);
    d("x");
    d.cancel();
    await Bun.sleep(50);
    expect(seen).toEqual(["c"]);
  });
});
