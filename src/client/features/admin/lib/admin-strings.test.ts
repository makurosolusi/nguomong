import { describe, expect, test } from "bun:test";
import i18next, { registeredStrings, type Strings } from "../../../i18n";
import "../admin.strings";
import { formatAudio, share, trendBars, trendDelta } from "./kpi";

const keys = (obj: Strings, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));

describe("admin strings", () => {
  test("en and id have the same keys", () => {
    const admin = registeredStrings().get("admin");
    expect(admin).toBeDefined();
    expect(keys(admin?.id ?? {}).sort()).toEqual(keys(admin?.en ?? {}).sort());
  });

  test("super_admin reads Developer in both languages", () => {
    expect(i18next.t("admin:role.super_admin", { lng: "en" })).toBe("Developer");
    expect(i18next.t("admin:role.super_admin", { lng: "id" })).toBe("Developer");
  });

  test("every ban preset and usage range has a label", () => {
    for (const k of ["1d", "7d", "30d", "forever"]) expect(i18next.t(`admin:users.ban.presets.${k}`, { lng: "en" })).not.toContain("presets");
    for (const k of ["today", "7d", "30d", "90d"]) expect(i18next.t(`admin:usage.ranges.${k}`, { lng: "id" })).not.toContain("ranges");
  });
});

describe("kpi helpers", () => {
  test("trendDelta compares today with the 7-day daily average", () => {
    expect(trendDelta(140, 700)).toBeCloseTo(0.4);
    expect(trendDelta(50, 700)).toBeCloseTo(-0.5);
    expect(trendDelta(10, 0)).toBeNull();
  });

  test("trendBars scale to the larger side and survive zeros", () => {
    expect(trendBars(200, 700)).toEqual({ today: 100, average: 50 });
    expect(trendBars(0, 0)).toEqual({ today: 0, average: 0 });
  });

  test("share guards division by zero; formatAudio picks the two largest units", () => {
    expect(share(1, 4)).toBe(0.25);
    expect(share(3, 0)).toBe(0);
    expect(formatAudio(7_500_000, "en")).toBe("2h 5m");
    expect(formatAudio(38_000, "en")).toBe("38s");
  });
});
