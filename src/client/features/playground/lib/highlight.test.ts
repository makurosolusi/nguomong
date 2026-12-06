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

  test("locateSegments prefers server char offsets and trims edge whitespace", () => {
    const r = locateSegments(input, [
      { text: "unrelated spoken words", startSec: 0, charStart: 0, charEnd: 13 },
      { text: "x", startSec: 1, charStart: 13, charEnd: 39 },
      { text: "y", startSec: 3, charStart: 39, charEnd: input.length },
    ]);
    expect(input.slice(r[0]!.from, r[0]!.to)).toBe("Hello there.");
    expect(input.slice(r[1]!.from, r[1]!.to)).toBe("It costs Rp 15.000 today.");
    expect(input.slice(r[2]!.from, r[2]!.to)).toBe("Bye!");
  });

  test("locateSegments ignores offsets outside the input", () => {
    const r = locateSegments(input, [{ text: "Hello there.", startSec: 0, charStart: 0, charEnd: 9999 }]);
    expect(input.slice(r[0]!.from, r[0]!.to)).toBe("Hello there.");
  });

  test("locateSegments falls back proportionally when normalization changed the wording", () => {
    const normalized = locateSegments(input, [
      { text: "Hello there.", startSec: 0 },
      { text: "It costs rupiah lima belas ribu today.", startSec: 1 },
      { text: "Bye!", startSec: 3 },
    ]);
    expect(normalized[1]!.from).toBeGreaterThanOrEqual(normalized[0]!.to);
    expect(normalized[2]!.to).toBeLessThanOrEqual(input.length);
  });

  test("locateSegments aligns normalized chunks through the words normalization kept", () => {
    const text = "Rapat dimulai pukul 08.30 pada 17 Agustus 1945. Harga tiket Rp 15.000, diskon 3,5% untuk dr. Rina. Terima kasih sudah hadir.";
    // Chunks exactly as the server sent them for this input (note chunk 0 ends mid-sentence).
    const r = locateSegments(text, [
      { text: "Rapat dimulai pukul delapan tiga puluh pada tujuh belas", startSec: 0 },
      { text: "Agustus seribu sembilan ratus empat puluh lima. Harga tiket lima belas ribu rupiah, diskon tiga koma lima persen untuk dokter Rina. Terima kasih sudah hadir.", startSec: 4.7 },
    ]);
    expect(text.slice(r[0]!.from, r[0]!.to)).toBe("Rapat dimulai pukul 08.30 pada");
    expect(text.slice(r[1]!.from, r[1]!.to)).toBe("17 Agustus 1945. Harga tiket Rp 15.000, diskon 3,5% untuk dr. Rina. Terima kasih sudah hadir.");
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
