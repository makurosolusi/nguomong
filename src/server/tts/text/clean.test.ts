import { describe, expect, test } from "bun:test";
import { cleanText } from "./clean.ts";

describe("cleanText", () => {
  const cases: [string, string, string][] = [
    ["heading", "# Judul Besar\nIsi teks.", "Judul Besar. Isi teks."],
    ["bold and italic", "Ini **tebal**, *miring* dan __tebal__ serta _miring_.", "Ini tebal, miring dan tebal serta miring."],
    ["snake_case kept", "pakai nama_variabel di sini", "pakai nama_variabel di sini"],
    ["link keeps text", "Baca [dokumentasi kami](https://example.com/docs) ya.", "Baca dokumentasi kami ya."],
    ["image removed", "Lihat ![gambar](https://x.io/a.png) ini.", "Lihat ini."],
    ["bare url removed, period kept", "Kunjungi https://example.com/path?q=1.", "Kunjungi."],
    ["www url removed", "Buka www.contoh.id sekarang", "Buka sekarang"],
    ["inline code removed", "Jalankan `bun install` dulu.", "Jalankan dulu."],
    ["code fence removed", "Sebelum\n```ts\nconst a = 1;\n```\nSesudah", "Sebelum Sesudah"],
    ["unclosed fence removed", "Sebelum\n```\ncode", "Sebelum"],
    ["html tags removed", "Halo <b>dunia</b><br/>apa kabar", "Halo dunia apa kabar"],
    ["html comment", "A <!-- hidden --> B", "A B"],
    ["bullets", "- satu\n- dua\n* tiga", "satu. dua. tiga."],
    ["numbered list", "1. apel\n2) jeruk", "apel. jeruk."],
    ["checkbox", "- [x] selesai", "selesai."],
    ["blockquote", "> kutipan penting", "kutipan penting."],
    ["table", "| Nama | Umur |\n|---|---|\n| Budi | 30 |", "Nama, Umur. Budi, 30."],
    ["horizontal rule", "atas\n\n---\n\nbawah", "atas\n\nbawah"],
    ["emoji", "Halo \u{1F600} dunia \u{1F680}\u{2764}️!", "Halo dunia!"],
    ["flag emoji", "Indonesia \u{1F1EE}\u{1F1E9} hebat", "Indonesia hebat"],
    ["keeps punctuation", "Apa kabar? Baik, terima kasih; sampai jumpa!", "Apa kabar? Baik, terima kasih; sampai jumpa!"],
    ["collapses whitespace", "a   b\t\tc  \n  d", "a b c d"],
    ["keeps paragraph break", "satu.\n\n\n\ndua.", "satu.\n\ndua."],
    ["soft line break joins", "baris satu\nbaris dua", "baris satu baris dua"],
    ["entities", "Tom&nbsp;&amp;&nbsp;Jerry", "Tom & Jerry"],
    ["only markup yields empty", "```\ncode\n```\n\n![x](y)", ""],
  ];
  test.each(cases)("%s", (_name, input, expected) => {
    expect(cleanText(input)).toBe(expected);
  });
});
