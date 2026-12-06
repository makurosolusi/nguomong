import { describe, expect, test } from "bun:test";
import { chunkForLatency, splitSentences } from "./chunk.ts";
import { prepare } from "./index.ts";

const squash = (s: string): string => s.replace(/\s+/g, "");
const joined = (text: string): string => squash(chunkForLatency(text).map((c) => c.text).join(" "));

describe("splitSentences", () => {
  const cases: [string, string[]][] = [
    ["Satu. Dua! Tiga?", ["Satu.", "Dua!", "Tiga?"]],
    ["Harganya 3,5 juta dan 3.5 kg. Lalu pergi.", ["Harganya 3,5 juta dan 3.5 kg.", "Lalu pergi."]],
    ["Pergi ke dr. Budi besok. Lalu pulang.", ["Pergi ke dr. Budi besok.", "Lalu pulang."]],
    ["Tanya Mr. Smith e.g. tentang itu. Selesai.", ["Tanya Mr. Smith e.g. tentang itu.", "Selesai."]],
    ["Buku J. K. Rowling bagus. Ya.", ["Buku J. K. Rowling bagus.", "Ya."]],
    ["Well... maybe not. Okay.", ["Well... maybe not.", "Okay."]],
    ["Tunggu... Lalu dia pergi.", ["Tunggu...", "Lalu dia pergi."]],
    ["Dia berkata \"pergi.\" Lalu diam.", ["Dia berkata \"pergi.\"", "Lalu diam."]],
    ["Harga Rp 15.000. Murah.", ["Harga Rp 15.000.", "Murah."]],
  ];
  test.each(cases)("%s", (input, expected) => {
    expect(splitSentences(input)).toEqual(expected);
  });
});

describe("chunkForLatency", () => {
  test("empty input yields no chunks", () => {
    expect(chunkForLatency("  \n ")).toEqual([]);
  });

  test("first chunk ends at the first sentence end", () => {
    const [first, ...rest] = chunkForLatency("Halo dunia. Ini kalimat kedua yang agak lebih panjang. Ketiga.");
    expect(first?.text).toBe("Halo dunia.");
    expect(first?.pauseAfterMs).toBe(120);
    expect(rest.map((c) => c.text)).toEqual(["Ini kalimat kedua yang agak lebih panjang. Ketiga."]);
  });

  test("long first sentence is cut at the first comma after 4 words", () => {
    const text = "Pada suatu hari yang cerah, kami pergi ke pasar untuk membeli sayur dan buah segar.";
    const [first, second] = chunkForLatency(text);
    expect(first).toEqual({ text: "Pada suatu hari yang cerah,", pauseAfterMs: 60 });
    expect(second?.text).toBe("kami pergi ke pasar untuk membeli sayur dan buah segar.");
  });

  test("a comma before 4 words is skipped", () => {
    const text = "Ya, tentu saja kami akan datang ke acara besar itu pada hari Minggu depan nanti.";
    const [first] = chunkForLatency(text);
    expect(first?.text.length).toBeLessThanOrEqual(60);
    expect(first?.text.startsWith("Ya, tentu saja kami")).toBe(true);
    expect(first?.text.endsWith(",")).toBe(false);
  });

  test("no comma: cut at the last space within the cap", () => {
    const text = "kata ".repeat(30).trim() + ".";
    const [first] = chunkForLatency(text);
    expect(first?.text.length).toBeLessThanOrEqual(60);
    expect(first?.text.endsWith("kata")).toBe(true);
    expect(first?.pauseAfterMs).toBe(0);
  });

  test("a single word longer than the cap stays whole", () => {
    const [first] = chunkForLatency(`${"a".repeat(80)} dan lain-lain.`);
    expect(first?.text).toBe("a".repeat(80));
  });

  test("custom firstMaxChars and maxChars are honoured", () => {
    const chunks = chunkForLatency("Satu dua tiga empat lima enam. Tujuh delapan sembilan. Sepuluh sebelas.", { firstMaxChars: 10, maxChars: 30 });
    expect(chunks[0]?.text.length).toBeLessThanOrEqual(10);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(30);
  });

  test("rest packs whole sentences up to maxChars", () => {
    const s = "Kalimat pendek ini berisi sekitar empat puluh karakter.";
    const text = `Halo. ${Array(10).fill(s).join(" ")}`;
    const chunks = chunkForLatency(text);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(300);
    for (const c of chunks.slice(1)) expect(c.text.endsWith(".")).toBe(true);
    expect(chunks.length).toBeGreaterThan(2);
  });

  test("a sentence longer than max splits at commas, then spaces", () => {
    const clause = "ini adalah klausa yang cukup panjang";
    const commaText = Array(12).fill(clause).join(", ") + ".";
    const commaChunks = chunkForLatency(`Halo. ${commaText}`);
    for (const c of commaChunks) expect(c.text.length).toBeLessThanOrEqual(300);
    expect(commaChunks.slice(1, -1).every((c) => c.text.endsWith(","))).toBe(true);
    const spaceText = Array(120).fill("kata").join(" ") + ".";
    for (const c of chunkForLatency(`Halo. ${spaceText}`)) expect(c.text.length).toBeLessThanOrEqual(300);
  });

  test("pauses: sentence 120, comma/semicolon/colon 60, paragraph 250, other 0", () => {
    const chunks = chunkForLatency("Satu kalimat.\n\nDua kalimat.\n\nTiga kalimat");
    expect(chunks.map((c) => c.pauseAfterMs)).toEqual([250, 250, 0]);
    const [a, b] = chunkForLatency("Kalimat pertama dengan anak kalimat, lalu sisanya berlanjut sampai akhir yang cukup panjang untuk dipecah.");
    expect(a?.pauseAfterMs).toBe(60);
    expect(b?.pauseAfterMs).toBe(120);
    expect(chunkForLatency("Pertanyaan?")[0]?.pauseAfterMs).toBe(120);
    expect(chunkForLatency("Catatan:")[0]?.pauseAfterMs).toBe(60);
  });

  test("never splits inside decimals or abbreviations", () => {
    const text = "Suhunya 3,5 derajat dan 3.5 persen naik. Hubungi dr. Budi atau Mr. Smith, e.g. besok pagi. Selesai.";
    const chunks = chunkForLatency(text, { firstMaxChars: 20, maxChars: 40 });
    const texts = chunks.map((c) => c.text);
    expect(texts.some((t) => t.endsWith("3,") || t.startsWith("5 "))).toBe(false);
    expect(texts.some((t) => t.endsWith("dr.") || t.endsWith("Mr.") || t.endsWith("e.g."))).toBe(false);
    expect(squash(texts.join(" "))).toBe(squash(text));
  });

  test("invariants on mixed text: lossless modulo whitespace, first <= 60, all <= 300", () => {
    const text = [
      "Selamat pagi semuanya, hari ini kita akan membahas tiga hal penting dari proyek ini.",
      "Pertama, anggaran sebesar 15.000 rupiah. Kedua, jadwal pukul 08.30! Ketiga, tim dr. Budi... siap?",
      "",
      "Paragraf kedua " + "yang sangat panjang sekali ".repeat(20) + "berakhir di sini.",
    ].join("\n");
    const chunks = chunkForLatency(text);
    expect(chunks[0]?.text.length).toBeLessThanOrEqual(60);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(300);
    expect(joined(text)).toBe(squash(text));
  });
});

describe("prepare", () => {
  test("clean -> normalize -> chunk", () => {
    const chunks = prepare("# Info\n\nHarga **Rp 15.000** pada pk. 08.30, naik 3,5%.", "id", "full");
    expect(chunks.map((c) => c.text).join(" ")).toBe("Info. Harga lima belas ribu rupiah pada pukul delapan tiga puluh, naik tiga koma lima persen.");
    expect(chunks[0]?.text).toBe("Info.");
    expect(chunks[0]?.pauseAfterMs).toBe(250);
  });

  test("empty after cleaning returns []", () => {
    expect(prepare("```\ncode\n```", "id", "full")).toEqual([]);
    expect(prepare("   ", "en", "basic")).toEqual([]);
    expect(prepare("\u{1F600}\u{1F680}", "en", "none")).toEqual([]);
  });

  test("level none skips normalization", () => {
    const [c] = prepare("Rp 15.000", "id", "none");
    expect(c?.text).toBe("Rp 15.000");
  });

  test("english pipeline", () => {
    const text = prepare("Dr. Smith paid $5 on August 17, 1945.", "en", "full").map((c) => c.text).join(" ");
    expect(text).toBe("Doctor Smith paid five dollars on August seventeenth, nineteen forty-five.");
  });
});
