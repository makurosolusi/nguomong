import { describe, expect, test } from "bun:test";
import { BanBodySchema } from "../../../../shared/admin.schema";
import { ROLES, type Role } from "../../../../shared/roles";
import { canManage } from "../../../../server/guards/policy";
import { initialTableState, tableReducer } from "../../../components/ui/data-table.logic";
import { banBody, BAN_PRESETS } from "./ban";
import { canChooseRole, rowVerdicts } from "./user-policy";
import { userListQuery } from "./user-query";

describe("userListQuery", () => {
  test("default state pages from offset 0 with no sort, search or filters", () => {
    expect(userListQuery(initialTableState())).toEqual({ limit: "20", offset: "0" });
  });

  test("builds offset, trimmed search, filters and sort from table state", () => {
    let s = initialTableState({ pageSize: 10 });
    s = tableReducer(s, { type: "search", search: "ana" });
    s = tableReducer(s, { type: "filter", id: "role", value: "admin" });
    s = tableReducer(s, { type: "filter", id: "banned", value: "true" });
    s = tableReducer(s, { type: "sort", id: "name" });
    s = tableReducer(s, { type: "sort", id: "name" });
    s = tableReducer(s, { type: "page", page: 3 });
    expect(userListQuery(s)).toEqual({ limit: "10", offset: "20", search: "ana", role: "admin", banned: "true", sort: "name", order: "desc" });
  });

  test("drops unknown sort ids and invalid filter values", () => {
    const s = initialTableState({ sort: { id: "nope", dir: "asc" }, filters: { role: "root", banned: "maybe" }, search: "   " });
    expect(userListQuery(s)).toEqual({ limit: "20", offset: "0" });
  });
});

describe("pending approval", () => {
  const admin = { id: "adm", role: "admin" as const };
  const waiting = { id: "u", role: "user" as const, banned: false, approvalStatus: "pending" as const };

  test("approve and reject are open for a waiting user, closed once approved or rejected", () => {
    expect(rowVerdicts(admin, waiting).approve).toEqual({ allowed: true });
    expect(rowVerdicts(admin, waiting).reject).toEqual({ allowed: true });
    expect(rowVerdicts(admin, { ...waiting, approvalStatus: "approved" }).approve).toEqual({ allowed: false, reason: "notPending" });
    expect(rowVerdicts(admin, { ...waiting, banned: true }).approve).toEqual({ allowed: true }); // re-admits a rejected account
    expect(rowVerdicts(admin, { ...waiting, banned: true }).reject).toEqual({ allowed: false, reason: "alreadyBanned" });
  });

  test("an admin may not approve another admin (mirrors the server policy)", () => {
    expect(rowVerdicts(admin, { ...waiting, id: "a2", role: "admin" }).approve).toEqual({ allowed: false, reason: "elevated" });
    for (const action of ["approve", "reject"] as const) {
      for (const target of ROLES) {
        const allowed = rowVerdicts({ id: "sa", role: "super_admin" }, { ...waiting, role: target })[action].allowed;
        expect(allowed).toBe(canManage({ id: "sa", role: "super_admin" }, { id: "u", role: target }, action));
      }
    }
  });

  test("the Pending tab asks the server for approval=pending", () => {
    expect(userListQuery(tableReducer(initialTableState(), { type: "filter", id: "approval", value: "pending" }))).toEqual({ limit: "20", offset: "0", approval: "pending" });
    expect(userListQuery(initialTableState({ filters: { approval: "nope" } }))).toEqual({ limit: "20", offset: "0" });
  });
});

describe("ban duration mapping", () => {
  test("each preset maps to expiresInDays, forever sends none", () => {
    expect(BAN_PRESETS.map((p) => banBody(p.id, "").expiresInDays)).toEqual([1, 7, 30, undefined]);
  });

  test("blank reason is omitted, reason is trimmed, body satisfies the server schema", () => {
    expect(banBody("7d", "   ")).toEqual({ expiresInDays: 7 });
    expect(banBody("forever", "  spam  ")).toEqual({ reason: "spam" });
    for (const p of BAN_PRESETS) expect(BanBodySchema.safeParse(banBody(p.id, "x")).success).toBe(true);
  });
});

describe("rowVerdicts", () => {
  const target = (role: Role, banned = false, id = "t") => ({ id, role, banned });

  test("admin acts on plain users only; elevated targets are denied with a reason", () => {
    const admin = { id: "a", role: "admin" as const };
    expect(rowVerdicts(admin, target("user")).delete).toEqual({ allowed: true });
    expect(rowVerdicts(admin, target("admin")).ban).toEqual({ allowed: false, reason: "elevated" });
    expect(rowVerdicts(admin, target("super_admin", true)).unban).toEqual({ allowed: false, reason: "elevated" });
  });

  test("self is always denied, even for a super_admin", () => {
    const dev = { id: "d", role: "super_admin" as const };
    expect(rowVerdicts(dev, target("super_admin", false, "d")).delete).toEqual({ allowed: false, reason: "self" });
    expect(rowVerdicts(dev, target("admin")).ban).toEqual({ allowed: true });
  });

  test("ban needs an active account, unban a banned one", () => {
    const admin = { id: "a", role: "admin" as const };
    expect(rowVerdicts(admin, target("user", true)).ban).toEqual({ allowed: false, reason: "alreadyBanned" });
    expect(rowVerdicts(admin, target("user", false)).unban).toEqual({ allowed: false, reason: "notBanned" });
    expect(rowVerdicts(admin, target("user", true)).unban).toEqual({ allowed: true });
  });

  test("agrees with the server policy for every actor x target x self combination", () => {
    for (const actorRole of ROLES) {
      for (const targetRole of ROLES) {
        for (const self of [true, false]) {
          const actor = { id: "x", role: actorRole };
          const t = { id: self ? "x" : "y", role: targetRole };
          const v = rowVerdicts(actor, { ...t, banned: false }).delete;
          expect([actorRole, targetRole, self, v.allowed]).toEqual([actorRole, targetRole, self, canManage(actor, t, "delete")]);
        }
      }
    }
  });

  test("only a super_admin may choose the new account's role", () => {
    expect(ROLES.map(canChooseRole)).toEqual([false, false, true]);
  });
});
