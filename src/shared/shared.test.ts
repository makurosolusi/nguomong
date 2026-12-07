import { describe, expect, test } from "bun:test";
import { CursorPageQuerySchema, OffsetPageQuerySchema, PAGE_LIMIT_MAX, cursorPageSchema, offsetPageSchema } from "./page.schema";
import { ROLES, ROLE_DEFAULT_PAGE, ROLE_LABELS, hasRole, isRole } from "./roles";
import { SessionSchema } from "./session.schema";
import { SetupStateSchema } from "./setup.schema";
import { z } from "zod";

describe("roles", () => {
  test("hasRole is a total order user < admin < super_admin", () => {
    const expected: Record<string, boolean[]> = { user: [true, false, false], admin: [true, true, false], super_admin: [true, true, true] };
    for (const [role, row] of Object.entries(expected)) expect(ROLES.map((min) => hasRole(role, min))).toEqual(row);
  });

  test("signed-out and unknown roles never pass", () => {
    for (const r of [null, undefined, "", "root", "ADMIN"]) expect(hasRole(r, "user")).toBe(false);
    expect(isRole("admin")).toBe(true);
    expect(isRole("root")).toBe(false);
  });

  test("super_admin is labelled Developer; every role has a label and default page", () => {
    expect(ROLE_LABELS.super_admin).toBe("Developer");
    for (const r of ROLES) expect(ROLE_DEFAULT_PAGE[r]).toStartWith("/");
  });
});

describe("page schemas", () => {
  test("offset query coerces strings and applies defaults", () => {
    expect(OffsetPageQuerySchema.parse({})).toEqual({ limit: 20, offset: 0 });
    expect(OffsetPageQuerySchema.parse({ limit: "100", offset: "40" })).toEqual({ limit: 100, offset: 40 });
  });

  test("limit above the cap, zero, fractional or negative offset are rejected", () => {
    for (const q of [{ limit: PAGE_LIMIT_MAX + 1 }, { limit: 0 }, { limit: 1.5 }, { offset: -1 }]) {
      expect(OffsetPageQuerySchema.safeParse(q).success).toBe(false);
    }
    expect(CursorPageQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
  });

  test("cursor query keeps an optional opaque cursor", () => {
    expect(CursorPageQuerySchema.parse({ cursor: "42" })).toEqual({ limit: 20, cursor: "42" });
    expect(CursorPageQuerySchema.safeParse({ cursor: "" }).success).toBe(false);
  });

  test("page response schemas validate their item type", () => {
    expect(offsetPageSchema(z.number()).safeParse({ items: [1], total: 1, limit: 20, offset: 0 }).success).toBe(true);
    expect(offsetPageSchema(z.number()).safeParse({ items: ["x"], total: 1, limit: 20, offset: 0 }).success).toBe(false);
    expect(cursorPageSchema(z.string()).safeParse({ items: ["a"], nextCursor: null }).success).toBe(true);
  });
});

describe("session and setup schemas", () => {
  test("signed-out and signed-in sessions parse; unknown role does not", () => {
    expect(SessionSchema.safeParse({ instance: "claimed", user: null, impersonatedBy: null }).success).toBe(true);
    const user = { id: "u1", name: "A", email: "a@example.com", role: "admin", approvalStatus: "approved" };
    expect(SessionSchema.safeParse({ instance: "claimed", user, impersonatedBy: "u0" }).success).toBe(true);
    expect(SessionSchema.safeParse({ instance: "claimed", user: { ...user, role: "root" }, impersonatedBy: null }).success).toBe(false);
    expect(SessionSchema.safeParse({ instance: "open", user: null, impersonatedBy: null }).success).toBe(false);
  });

  test("setup state requires a known claim mode", () => {
    const ok = { state: "unclaimed", claimMode: "token", ownerHint: null, tokenFile: "/data/setup-token.txt" };
    expect(SetupStateSchema.safeParse(ok).success).toBe(true);
    expect(SetupStateSchema.safeParse({ ...ok, claimMode: "magic" }).success).toBe(false);
  });
});
