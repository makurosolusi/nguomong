import { describe, expect, test } from "bun:test";
import i18next, { registeredStrings, type Strings } from "../../i18n";
import { breadcrumbsFor } from "./breadcrumb-path";
import { activeItemId, NAV_ITEMS, navFor } from "./nav.config";
import { filterPalette } from "./palette-filter";
import { readCollapsed, SIDEBAR_STORAGE_KEY, writeCollapsed } from "./sidebar-state";
import "./shell.strings";

const ids = (role: string | null) => navFor(role).flatMap((g) => g.items.map((i) => i.id));
const flat = (obj: Strings, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : flat(v, `${prefix}${k}.`)));

describe("navFor for a pending account", () => {
  test("shows Profile only, whatever the role", () => {
    for (const role of ["user", "admin", "super_admin"]) expect(navFor(role, "pending").flatMap((g) => g.items.map((i) => i.id))).toEqual(["profile"]);
  });
});

describe("navFor", () => {
  test("user sees the workspace group only", () => {
    expect(ids("user")).toEqual(["app", "playground", "keys", "profile"]);
  });
  test("admin adds overview, users and usage", () => {
    expect(ids("admin")).toEqual(["app", "playground", "keys", "profile", "admin", "admin-users", "admin-usage"]);
  });
  test("super_admin adds the developer group with the API docs link", () => {
    const all = ids("super_admin");
    expect(all).toEqual(NAV_ITEMS.map((i) => i.id));
    expect(NAV_ITEMS.find((i) => i.id === "dev-docs")).toMatchObject({ to: "/api/docs", external: true });
  });
  test("signed-out or unknown roles see nothing", () => {
    expect(navFor(null)).toEqual([]);
    expect(navFor("root")).toEqual([]);
  });
  test("activeItemId prefers the deepest route", () => {
    const items = navFor("super_admin").flatMap((g) => g.items);
    expect(activeItemId(items, "/app/keys")).toBe("keys");
    expect(activeItemId(items, "/app")).toBe("app");
    expect(activeItemId(items, "/dev/users/42")).toBe("dev-users");
    expect(activeItemId(items, "/nowhere")).toBeNull();
  });
});

describe("breadcrumbsFor", () => {
  test("builds one crumb per prefix with i18n keys", () => {
    expect(breadcrumbsFor("/dev/audit-log")).toEqual([
      { to: "/dev", labelKey: "crumb.dev", text: "dev" },
      { to: "/dev/audit-log", labelKey: "crumb.auditLog", text: "audit-log" },
    ]);
  });
  test("keeps unknown segments as raw text and decodes them", () => {
    const last = breadcrumbsFor("/admin/users/a%20b").at(-1);
    expect(last).toEqual({ to: "/admin/users/a%20b", labelKey: null, text: "a b" });
  });
  test("survives a malformed escape and the root path", () => {
    expect(breadcrumbsFor("/admin/%E0%A4%A")[1]?.text).toBe("%E0%A4%A");
    expect(breadcrumbsFor("/")).toEqual([]);
  });
});

describe("sidebar collapse persistence", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  test("defaults to expanded, round-trips collapsed", () => {
    const s = memory();
    expect(readCollapsed(s)).toBe(false);
    writeCollapsed(s, true);
    expect(s.m.get(SIDEBAR_STORAGE_KEY)).toBe("collapsed");
    expect(readCollapsed(s)).toBe(true);
    writeCollapsed(s, false);
    expect(readCollapsed(s)).toBe(false);
  });
  test("blocked storage never throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readCollapsed(broken)).toBe(false);
    expect(() => writeCollapsed(broken, true)).not.toThrow();
    expect(readCollapsed(null)).toBe(false);
  });
});

describe("filterPalette", () => {
  const entries = [
    { id: "keys", label: "API keys", keywords: "Workspace /app/keys" },
    { id: "users", label: "Users", keywords: "Admin /admin/users" },
    { id: "rolesUsers", label: "Users & roles", keywords: "Developer /dev/users" },
    { id: "profile", label: "Profile", keywords: "Workspace /profile" },
  ];
  test("empty query keeps order", () => {
    expect(filterPalette(entries, "  ").map((e) => e.id)).toEqual(["keys", "users", "rolesUsers", "profile"]);
  });
  test("prefix matches rank before keyword matches and every word must match", () => {
    expect(filterPalette(entries, "us").map((e) => e.id)).toEqual(["users", "rolesUsers"]);
    expect(filterPalette(entries, "users roles").map((e) => e.id)).toEqual(["rolesUsers"]);
    expect(filterPalette(entries, "admin").map((e) => e.id)).toEqual(["users"]);
  });
  test("ignores case and accents; no match is empty", () => {
    expect(filterPalette([{ id: "a", label: "Pengaturan Éxtra" }], "EXTRA")).toHaveLength(1);
    expect(filterPalette(entries, "zzz")).toEqual([]);
  });
});

describe("shell strings", () => {
  test("en and id have identical keys", () => {
    const bundle = registeredStrings().get("shell");
    expect(bundle).toBeDefined();
    expect(flat(bundle!.id).sort()).toEqual(flat(bundle!.en).sort());
  });
  test("every nav and crumb key resolves in both locales", () => {
    for (const lng of ["en", "id"]) {
      for (const item of NAV_ITEMS) expect(i18next.exists(item.labelKey, { ns: "shell", lng })).toBe(true);
      for (const { labelKey } of breadcrumbsFor("/dev/audit-log")) expect(i18next.exists(labelKey ?? "", { ns: "shell", lng })).toBe(true);
    }
  });
});
