import { describe, expect, test } from "bun:test";
import i18next, { registeredStrings, type Strings } from "../../i18n";
import { AUDIT_ACTIONS, GROUP_ORDER, auditActionKey } from "./dev.logic";
import "./dev.strings";

const keys = (obj: Strings, prefix = ""): string[] => Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));

describe("dev strings", () => {
  const dict = registeredStrings().get("dev");

  test("en and id have exactly the same keys", () => {
    expect(dict).toBeDefined();
    if (!dict) return;
    expect(keys(dict.id).sort()).toEqual(keys(dict.en).sort());
  });

  test("no value is empty and interpolation placeholders match between locales", () => {
    if (!dict) throw new Error("dev strings not registered");
    const placeholders = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
    const get = (o: Strings, path: string) => path.split(".").reduce<Strings | string>((acc, k) => (typeof acc === "string" ? acc : (acc[k] as Strings | string)), o);
    for (const key of keys(dict.en)) {
      const en = get(dict.en, key) as string;
      const id = get(dict.id, key) as string;
      expect(en.length).toBeGreaterThan(0);
      expect(placeholders(id)).toEqual(placeholders(en));
    }
  });

  test("every audit action and settings group has a label", () => {
    for (const lng of ["en", "id"]) {
      for (const a of AUDIT_ACTIONS) expect(i18next.exists(`dev:audit.actions.${auditActionKey(a)}`, { lng })).toBe(true);
      for (const g of GROUP_ORDER) expect(i18next.exists(`dev:settings.groups.${g}`, { lng })).toBe(true);
    }
  });
});
