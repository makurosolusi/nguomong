import { describe, expect, test } from "bun:test";
import type { ApprovalStatus } from "../../shared/approval";
import { ROLE_DEFAULT_PAGE, ROLES, type Role } from "../../shared/roles";
import type { Session } from "../../shared/session.schema";
import i18next, { registeredStrings } from "../i18n";
import { decideAccess, loginUrl, safeRedirect, type AccessRule, type Decision } from "./access";
import { defineFeatureRoutes, routesForArea } from "./registry";
import "./routes.strings";

const user = (role: Role, approvalStatus: ApprovalStatus = "approved"): Session["user"] => ({ id: "u1", name: "N", email: "n@x.test", role, approvalStatus });
const claimed = (role?: Role, approvalStatus: ApprovalStatus = "approved"): Session => ({ instance: "claimed", user: role ? user(role, approvalStatus) : null, impersonatedBy: null });
const redirectTo = (to: string): Decision => ({ type: "redirect", to });
const allow: Decision = { type: "allow" };
const auth = (min: Role): AccessRule => ({ kind: "auth", min });

describe("decideAccess for an account waiting for approval", () => {
  const pending = (role: Role = "user") => claimed(role, "pending");

  test("only /profile opens; every other signed-in area redirects there and remembers the target", () => {
    expect(decideAccess(pending(), "/profile", "", auth("user"))).toEqual(allow);
    expect(decideAccess(pending(), "/profile", "?tab=security", auth("user"))).toEqual(allow);
    expect(decideAccess(pending(), "/app/keys", "?a=1", auth("user"))).toEqual(redirectTo(`/profile?redirect=${encodeURIComponent("/app/keys?a=1")}`));
    expect(decideAccess(pending("admin"), "/admin/users", "", auth("admin"))).toEqual(redirectTo(`/profile?redirect=${encodeURIComponent("/admin/users")}`));
    expect(decideAccess(pending(), "/playground", "", auth("user"))).toEqual(redirectTo(`/profile?redirect=${encodeURIComponent("/playground")}`));
  });

  test("/ and login pages lead to /profile, keeping a safe redirect", () => {
    expect(decideAccess(pending(), "/", "", { kind: "any" })).toEqual(redirectTo("/profile"));
    expect(decideAccess(pending(), "/login", "", { kind: "public" })).toEqual(redirectTo("/profile"));
    expect(decideAccess(pending(), "/login", "?redirect=%2Fapp", { kind: "public" })).toEqual(redirectTo(`/profile?redirect=${encodeURIComponent("/app")}`));
    expect(decideAccess(pending(), "/login", "?redirect=%2F%2Fevil.test", { kind: "public" })).toEqual(redirectTo("/profile"));
  });

  test("once approved the same visitor reaches /app again", () => {
    expect(decideAccess(claimed("user"), "/app", "", auth("user"))).toEqual(allow);
  });
});

describe("decideAccess", () => {
  test("unclaimed instance sends every path except /setup to /setup", () => {
    for (const instance of ["unclaimed", "claiming"] as const) {
      const s: Session = { instance, user: null, impersonatedBy: null };
      for (const p of ["/", "/login", "/app", "/403", "/nope"]) expect(decideAccess(s, p, "", { kind: "any" })).toEqual(redirectTo("/setup"));
      expect(decideAccess(s, "/setup", "", { kind: "setup" })).toEqual(allow);
      expect(decideAccess(s, "/setup/google", "", { kind: "setup" })).toEqual(allow);
    }
  });

  test("a claimed instance no longer serves /setup", () => {
    expect(decideAccess(claimed(), "/setup", "", { kind: "setup" })).toEqual({ type: "notFound" });
  });

  test("/ goes to the default page per role, or /login", () => {
    expect(decideAccess(claimed(), "/", "", { kind: "any" })).toEqual(redirectTo("/login"));
    for (const role of ROLES) expect(decideAccess(claimed(role), "/", "", { kind: "any" })).toEqual(redirectTo(ROLE_DEFAULT_PAGE[role]));
  });

  test("signed-out visitors are sent to login with an encoded redirect", () => {
    expect(decideAccess(claimed(), "/admin/users", "?page=2&q=a b", auth("admin"))).toEqual(
      redirectTo(`/login?redirect=${encodeURIComponent("/admin/users?page=2&q=a b")}`),
    );
  });

  test("role matrix: allow at or above the minimum, else /403", () => {
    const expected: Record<Role, Record<Role, boolean>> = {
      user: { user: true, admin: false, super_admin: false },
      admin: { user: true, admin: true, super_admin: false },
      super_admin: { user: true, admin: true, super_admin: true },
    };
    for (const role of ROLES) {
      for (const min of ROLES) {
        expect(decideAccess(claimed(role), "/x", "", auth(min))).toEqual(expected[role][min] ? allow : redirectTo("/403"));
      }
    }
  });

  test("public pages bounce signed-in users to a safe redirect or their home", () => {
    expect(decideAccess(claimed(), "/login", "", { kind: "public" })).toEqual(allow);
    expect(decideAccess(claimed("admin"), "/login", "", { kind: "public" })).toEqual(redirectTo("/app"));
    expect(decideAccess(claimed("user"), "/login", "?redirect=%2Fprofile", { kind: "public" })).toEqual(redirectTo("/profile"));
    expect(decideAccess(claimed("user"), "/login", "?redirect=https%3A%2F%2Fevil.test", { kind: "public" })).toEqual(redirectTo("/app"));
  });
});

describe("safeRedirect", () => {
  test("accepts same-origin relative paths", () => {
    expect(safeRedirect("/app")).toBe("/app");
    expect(safeRedirect("/admin/users?page=2#top")).toBe("/admin/users?page=2#top");
  });

  test("rejects anything that could leave the origin", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "evil", "", "/a\nb", "/\t/evil.test"]) {
      expect(safeRedirect(bad)).toBeNull();
    }
    expect(safeRedirect(null)).toBeNull();
    expect(safeRedirect(undefined)).toBeNull();
  });

  test("loginUrl drops an unsafe target", () => {
    expect(loginUrl("//evil.test")).toBe("/login");
    expect(loginUrl("/app?a=1&b=2")).toBe("/login?redirect=%2Fapp%3Fa%3D1%26b%3D2");
  });
});

describe("feature route registry", () => {
  const a = defineFeatureRoutes("shell", [{ path: "app" }, { path: "app/keys" }]);
  const b = defineFeatureRoutes("shell", [{ path: "admin", minRole: "admin" }]);
  const c = defineFeatureRoutes("public", [{ path: "login" }]);

  test("merges groups per area in registration order", () => {
    expect(routesForArea([a, c, b], "shell").map((r) => r.path)).toEqual(["app", "app/keys", "admin"]);
    expect(routesForArea([a, c, b], "public").map((r) => r.path)).toEqual(["login"]);
    expect(routesForArea([a, b, c], "setup")).toEqual([]);
  });

  test("a duplicate path in one area throws", () => {
    expect(() => routesForArea([a, defineFeatureRoutes("shell", [{ path: "app" }])], "shell")).toThrow('"app"');
  });
});

describe("routes strings", () => {
  test("en and id have the same keys", () => {
    const entry = registeredStrings().get("routes");
    expect(entry).toBeDefined();
    const keys = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : keys(v as object, `${p}${k}.`)));
    expect(keys(entry!.id).sort()).toEqual(keys(entry!.en).sort());
    expect(i18next.getResource("en", "routes", "forbidden.code")).toBe("403");
  });
});
