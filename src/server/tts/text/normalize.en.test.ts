import { describe, expect, test } from "bun:test";
import { normalize } from "./normalize.ts";

const full = (t: string): string => normalize(t, "en", "full");

describe("normalize en: numbers", () => {
  const cases: [string, string][] = [
    ["0", "zero"],
    ["11", "eleven"],
    ["21", "twenty-one"],
    ["40", "forty"],
    ["100", "one hundred"],
    ["1000", "one thousand"],
    ["1001", "one thousand one"],
    ["15,000", "fifteen thousand"],
    ["1,000,000", "one million"],
    ["2,500,000,000", "two billion five hundred million"],
    ["3,000,000,000,000", "three trillion"],
    ["-5", "minus five"],
    ["3.5", "three point five"],
    ["0.25", "zero point two five"],
    ["1,234.56", "one thousand two hundred thirty-four point five six"],
  ];
  test.each(cases)("%s", (input, expected) => {
    expect(full(input)).toBe(expected);
  });
});

describe("normalize en: rules", () => {
  const cases: [string, string][] = [
    ["$5", "five dollars"],
    ["$1", "one dollar"],
    ["$5.50", "five dollars fifty cents"],
    ["$2 million", "two million dollars"],
    ["€10", "ten euros"],
    ["3.5%", "three point five percent"],
    ["8:30", "eight thirty"],
    ["8:05", "eight oh five"],
    ["8:00", "eight o'clock"],
    ["8:30 pm", "eight thirty P M"],
    ["3rd", "third"],
    ["1st", "first"],
    ["22nd", "twenty-second"],
    ["12th", "twelfth"],
    ["20th", "twentieth"],
    ["101st", "one hundred first"],
    ["August 17, 1945", "August seventeenth, nineteen forty-five"],
    ["August 17th", "August seventeenth"],
    ["08/17/1945", "August seventeenth, nineteen forty-five"],
    ["May 5, 2005", "May fifth, two thousand five"],
    ["Mr. Smith and Mrs. Jones", "Mister Smith and Missus Jones"],
    ["Dr. Who", "Doctor Who"],
    ["Ms. Lee", "Miz Lee"],
    ["St. Louis", "Saint Louis"],
    ["Main St.", "Main Street."],
    ["fruit, e.g., apples", "fruit, for example, apples"],
    ["that is, i.e. this", "that is, that is this"],
    ["apples, etc. Then we left", "apples, et cetera. Then we left"],
    ["Cats vs. dogs", "Cats versus dogs"],
    ["No. 5", "Number five"],
    ["5 km", "five kilometers"],
    ["1 kg", "one kilogram"],
    ["Tom & Jerry", "Tom and Jerry"],
    ["I have 3 apples costing $15.", "I have three apples costing fifteen dollars."],
  ];
  test.each(cases)("%s", (input, expected) => {
    expect(full(input)).toBe(expected);
  });
});
