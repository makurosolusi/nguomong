import { describe, expect, test } from "bun:test";
import { FakeEngine } from "../../app.fixtures";
import { prepare } from "../text";
import { chunkSpans } from "./offsets";
import { speakSse, type SpeakRequest } from "./index";

// test-only: mixed Indonesian sample with numbers, abbreviations and a paragraph break
const INPUT = [
  "Dr. Budi membeli 3 buku seharga Rp 15.000 di Jl. Merdeka No. 12 pada tgl. 17 Agustus 2024, lalu pulang naik bus nomor 45 sambil membaca buku itu dengan tenang.",
  "Harganya naik 10% dibanding bulan lalu! Apakah kamu setuju? Kurasa tidak, sebab kualitasnya biasa saja dan pengirimannya lambat sekali minggu ini.",
  "",
  "Paragraf kedua dimulai di sini. Ia menutup dengan kalimat pendek.",
].join("\n");

const spansOf = (input: string, lang = "id", level: "none" | "basic" | "full" = "full") =>
  chunkSpans(input, lang, level, prepare(input, lang, level));

describe("chunkSpans", () => {
  test("spans cover the whole input in order without overlap", () => {
    const chunks = prepare(INPUT, "id", "full");
    expect(chunks.length).toBeGreaterThan(2);
    const spans = spansOf(INPUT);
    expect(spans).toHaveLength(chunks.length);
    expect(spans[0]?.start).toBe(0);
    expect(spans.at(-1)?.end).toBe(INPUT.length);
    spans.forEach((s, i) => {
      expect(s.end).toBeGreaterThan(s.start);
      if (i > 0) expect(s.start).toBe(spans[i - 1]?.end as number);
    });
    expect(spans.map((s) => INPUT.slice(s.start, s.end)).join("")).toBe(INPUT);
  });

  test("a sentence edge is exact: the second paragraph starts its own chunk", () => {
    const spans = spansOf(INPUT);
    const para2 = INPUT.indexOf("Paragraf kedua");
    expect(spans.some((s) => INPUT.slice(s.start, s.end).trim().startsWith("Paragraf kedua"))).toBe(true);
    expect(spans.find((s) => s.start <= para2 && para2 < s.end)).toBeDefined();
  });

  test("interior boundaries land on whitespace, never inside a word or number", () => {
    for (const s of spansOf(INPUT).slice(0, -1)) {
      expect(/\s/.test(INPUT.charAt(s.end)) || /[.!?]\s*$/.test(INPUT.slice(0, s.end))).toBe(true);
    }
  });

  test("offsets are UTF-16 code units of the original input", () => {
    const input = "Halo 😀 dunia ini indah sekali. Sampai jumpa lagi besok pagi, ya!";
    const spans = spansOf(input);
    expect(spans.at(-1)?.end).toBe(input.length);
    expect(spans.map((s) => input.slice(s.start, s.end)).join("")).toBe(input);
  });
});

describe("nguomong.chunk event", () => {
  test("carries char_start/char_end matching the chunk spans", async () => {
    const req: SpeakRequest = { input: INPUT, voice: "F1", lang: "id", steps: 8, speed: 1, normalize: "full", format: "wav" };
    const r = await speakSse(new FakeEngine(), req);
    const text = await new Response(r.stream).text();
    const events = text.split("\n\n").filter(Boolean).map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);
    const chunks = events.filter((e) => e.type === "nguomong.chunk");
    const expected = spansOf(INPUT);
    expect(chunks.map((c) => [c.char_start, c.char_end])).toEqual(expected.map((s) => [s.start, s.end]));
  });
});
