import { describe, expect, test } from "bun:test";
import i18next, { registerStrings, registeredStrings, type Strings } from ".";

function keys(obj: Strings, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));
}

registerStrings("probe", { en: { hello: "Hello {{name}}", nested: { a: "A" } }, id: { hello: "Halo {{name}}", nested: { a: "A" } } });

describe("registerStrings", () => {
  test("merges a namespace per locale without touching the default one", () => {
    expect(i18next.t("probe:hello", { name: "Ana", lng: "en" })).toBe("Hello Ana");
    expect(i18next.t("probe:hello", { name: "Ana", lng: "id" })).toBe("Halo Ana");
    expect(i18next.t("probe:nested.a", { lng: "id" })).toBe("A");
    expect(i18next.t("app.name", { lng: "en" })).toBe("Nguomong");
  });

  test("every registered namespace has the same keys in en and id", () => {
    expect(registeredStrings().has("probe")).toBe(true);
    for (const [ns, { en, id }] of registeredStrings()) {
      expect([ns, keys(en).sort()]).toEqual([ns, keys(id).sort()]);
    }
  });
});
