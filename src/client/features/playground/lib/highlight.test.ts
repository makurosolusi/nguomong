import { describe, expect, test } from "bun:test";
import { activeChunkIndex, locateSegments, sliceByRanges } from "./highlight";

const input = "Hello there. It costs Rp 15.000 today. Bye!";

describe("highlight", () => {
  test("activeChunkIndex maps playback time to the chunk being spoken", () => {
    const starts = [0, 1.2, 3.5];
    expect(activeChunkIndex(starts, -0.1)).toBe(-1);
    expect(activeChunkIndex(starts, 0)).toBe(0);
    expect(activeChunkIndex(starts, 1.19)).toBe(0);
    expect(activeChunkIndex(starts, 1.2)).toBe(1);
    expect(activeChunkIndex(starts, 99)).toBe(2);
    expect(activeChunkIndex([], 1)).toBe(-1);
  });

  test("locateSegments finds chunk text in the input in order", () => {
    const r = locateSegments(input, [
      { text: "Hello there.", startSec: 0 },
      { text: "It costs Rp 15.000 today.", startSec: 1 },
      { text: "Bye!", startSec: 3 },
    ]);
    expect(input.slice(r[0]!.from, r[0]!.to)).toBe("Hello there.");
    expect(input.slice(r[1]!.from, r[1]!.to)).toBe("It costs Rp 15.000 today.");
    expect(input.slice(r[2]!.from, r[2]!.to)).toBe("Bye!");
  });

  test("locateSegments prefers server offsets and falls back proportionally for normalized text", () => {
    const withOffsets = locateSegments(input, [{ text: "ignored", startSec: 0, start: 13, end: 39 }]);
    expect(withOffsets).toEqual([{ from: 13, to: 39 }]);
    const normalized = locateSegments(input, [
      { text: "Hello there.", startSec: 0 },
      { text: "It costs rupiah lima belas ribu today.", startSec: 1 },
      { text: "Bye!", startSec: 3 },
    ]);
    expect(normalized[1]!.from).toBeGreaterThanOrEqual(normalized[0]!.to);
    expect(normalized[2]!.to).toBeLessThanOrEqual(input.length);
  });

  test("sliceByRanges keeps every character exactly once", () => {
    const ranges = locateSegments(input, [
      { text: "Hello there.", startSec: 0 },
      { text: "Bye!", startSec: 3 },
    ]);
    const pieces = sliceByRanges(input, ranges);
    expect(pieces.map((p) => p.text).join("")).toBe(input);
    expect(pieces.filter((p) => p.index >= 0).map((p) => p.index)).toEqual([0, 1]);
  });
});
