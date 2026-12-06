import { describe, expect, test } from "bun:test";
import { normalize } from "./normalize.ts";

const full = (t: string): string => normalize(t, "id", "full");

describe("normalize id: numbers", () => {
  const cases: [string, string][] = [
    ["0", "nol"],
    ["7", "tujuh"],
    ["10", "sepuluh"],
    ["11", "sebelas"],
    ["12", "dua belas"],
    ["19", "sembilan belas"],
    ["21", "dua puluh satu"],
    ["100", "seratus"],
    ["101", "seratus satu"],
    ["111", "seratus sebelas"],
    ["200", "dua ratus"],
    ["1000", "seribu"],
    ["1001", "seribu satu"],
    ["2000", "dua ribu"],
    ["15.000", "lima belas ribu"],
    ["100.000", "seratus ribu"],
    ["1.000.000", "satu juta"],
    ["1.001.000", "satu juta seribu"],
    ["2.500.000.000", "dua miliar lima ratus juta"],
    ["3.000.000.000.000", "tiga triliun"],
    ["-5", "minus lima"],
    ["3,5", "tiga koma lima"],
    ["0,25", "nol koma dua lima"],
    ["12.345,67", "dua belas ribu tiga ratus empat puluh lima koma enam tujuh"],
    ["007", "nol nol tujuh"],
  ];
  test.each(cases)("%s", (input, expected) => {
    expect(full(input)).toBe(expected);
  });
  test("range keeps the hyphen and does not read it as negative", () => {
    expect(full("2020-2021")).toBe("dua ribu dua puluh-dua ribu dua puluh satu");
  });
  test("digits glued to letters are left alone", () => {
    expect(full("model A4")).toBe("model A4");
  });
});

describe("normalize id: rules", () => {
  const cases: [string, string][] = [
    ["Rp 15.000", "lima belas ribu rupiah"],
    ["Rp15.000,00", "lima belas ribu rupiah"],
    ["Rp. 1.500,50", "seribu lima ratus koma lima nol rupiah"],
    ["Rp 5 juta", "lima juta rupiah"],
    ["Rp 15.000,-", "lima belas ribu rupiah"],
    ["Harga Rp 15.000.", "Harga lima belas ribu rupiah."],
    ["$5", "lima dolar"],
    ["3,5%", "tiga koma lima persen"],
    ["50 %", "lima puluh persen"],
    ["08.30", "delapan tiga puluh"],
    ["08:30", "delapan tiga puluh"],
    ["pk. 08.30", "pukul delapan tiga puluh"],
    ["Pukul 14.05", "Pukul empat belas nol lima"],
    ["pukul 08.00", "pukul delapan"],
    ["17 Agustus 1945", "tujuh belas Agustus seribu sembilan ratus empat puluh lima"],
    ["17/08/1945", "tujuh belas Agustus seribu sembilan ratus empat puluh lima"],
    ["17-08-1945", "tujuh belas Agustus seribu sembilan ratus empat puluh lima"],
    ["ke-3", "ketiga"],
    ["Ke-1", "Pertama"],
    ["ke-11", "kesebelas"],
    ["ke-20", "kedua puluh"],
    ["dr. Budi", "dokter Budi"],
    ["Dr. Budi", "Dokter Budi"],
    ["Bpk. Ahmad dan Ibu Siti", "Bapak Ahmad dan Ibu Siti"],
    ["Yth. Direktur", "Yang terhormat Direktur"],
    ["apel, jeruk, dll. Lalu pergi", "apel, jeruk, dan lain-lain. Lalu pergi"],
    ["apel, dsb., dst.", "apel, dan sebagainya, dan seterusnya."],
    ["hal tsb. benar", "hal tersebut benar"],
    ["No. 5", "Nomor lima"],
    ["Jl. Sudirman", "Jalan Sudirman"],
    ["5 km", "lima kilometer"],
    ["2 kg", "dua kilogram"],
    ["10 cm", "sepuluh sentimeter"],
    ["Tom & Jerry", "Tom dan Jerry"],
    ["+62 812-3456-7890", "plus enam dua delapan satu dua tiga empat lima enam tujuh delapan sembilan nol"],
    ["0812-3456-7890", "nol delapan satu dua tiga empat lima enam tujuh delapan sembilan nol"],
    ["Dia membeli 3 apel seharga Rp 15.000 pada pk. 08.30.", "Dia membeli tiga apel seharga lima belas ribu rupiah pada pukul delapan tiga puluh."],
  ];
  test.each(cases)("%s", (input, expected) => {
    expect(full(input)).toBe(expected);
  });
});

describe("normalize levels", () => {
  test("none returns the input untouched", () => {
    const raw = "  Rp 15.000 “dr.”  ";
    expect(normalize(raw, "id", "none")).toBe(raw);
  });
  test("basic unifies typography only", () => {
    expect(normalize("“Halo” — dunia…  Rp 15.000", "id", "basic")).toBe('"Halo" - dunia... Rp 15.000');
  });
  test("other languages get basic only, even at full", () => {
    expect(normalize("Hallo   “Welt” 15", "de", "full")).toBe('Hallo "Welt" 15');
  });
  test("language tags with region resolve to the base language", () => {
    expect(normalize("3,5%", "id-ID", "full")).toBe("tiga koma lima persen");
  });
});
