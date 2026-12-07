import { describe, expect, test } from "bun:test";
import { registeredStrings, type Strings } from "../../i18n";
import { decideAccess } from "../../routes/access";
import type { Session } from "../../../shared/session.schema";
import { authErrorKey, authErrorMessage, isSignupDisabled, isUnverified } from "./auth.errors";
import { afterAuthTarget, withRedirect } from "./auth.redirect";
import { changePasswordSchema, forgotSchema, loginSchema, registerSchema, resetSchema, type Translate } from "./auth.schema";
import "./auth.strings";
import "../profile/profile.strings";

// test-only: echo the key so assertions do not depend on copy
const t: Translate = (key) => key;

describe("form schemas", () => {
  test("login requires a valid email and a password", () => {
    expect(loginSchema(t).safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    const bad = loginSchema(t).safeParse({ email: "nope", password: "" });
    expect(bad.error?.issues.map((i) => i.message).sort()).toEqual(["auth:validation.emailInvalid", "auth:validation.passwordRequired"]);
  });

  test("register enforces name, email and the 8-char minimum", () => {
    expect(registerSchema(t).safeParse({ name: " Ana ", email: "ana@x.io", password: "12345678" }).success).toBe(true);
    const r = registerSchema(t).safeParse({ name: " ", email: "ana@x.io", password: "short" });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["name", "password"]);
  });

  test("forgot trims then validates the email", () => {
    expect(forgotSchema(t).safeParse({ email: "  a@b.co " }).data?.email).toBe("a@b.co");
    expect(forgotSchema(t).safeParse({ email: "" }).success).toBe(false);
  });

  test("reset and change-password flag a mismatched confirmation on `confirm`", () => {
    const r = resetSchema(t).safeParse({ password: "longenough1", confirm: "different1" });
    expect(r.error?.issues[0]?.path).toEqual(["confirm"]);
    expect(resetSchema(t).safeParse({ password: "longenough1", confirm: "longenough1" }).success).toBe(true);
    const c = changePasswordSchema(t).safeParse({ current: "old", password: "longenough1", confirm: "x", revokeOthers: true });
    expect(c.error?.issues[0]?.message).toBe("auth:validation.passwordMismatch");
  });
});

describe("redirect handling", () => {
  test("keeps same-origin paths", () => {
    expect(afterAuthTarget("?redirect=%2Fprofile%3Ftab%3Dsecurity")).toBe("/profile?tab=security");
  });

  test.each(["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "evil.com", ""])("rejects %p", (raw) => {
    expect(afterAuthTarget(`?redirect=${encodeURIComponent(raw)}`)).toBe("/");
  });

  test("falls back to / when absent and drops unsafe values from hop links", () => {
    expect(afterAuthTarget("")).toBe("/");
    expect(withRedirect("/register", "?redirect=%2Fkeys")).toBe("/register?redirect=%2Fkeys");
    expect(withRedirect("/register", "?redirect=%2F%2Fevil.com")).toBe("/register");
  });

  test("a signed-in visitor of a public page is sent to the safe target", () => {
    const session: Session = { instance: "claimed", user: { id: "u", name: "A", email: "a@b.co", role: "user", approvalStatus: "approved" }, impersonatedBy: null };
    expect(decideAccess(session, "/login", "?redirect=%2Fkeys", { kind: "public" })).toEqual({ type: "redirect", to: "/keys" });
    expect(decideAccess(session, "/login", "?redirect=%2F%2Fevil.com", { kind: "public" }).type).toBe("redirect");
  });
});

describe("error mapping", () => {
  test.each([
    [{ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, "invalidCredentials"],
    [{ code: "EMAIL_NOT_VERIFIED", status: 403 }, "emailNotVerified"],
    [{ code: "BANNED_USER", status: 403 }, "banned"],
    [{ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422 }, "emailTaken"],
    [{ code: "INVALID_TOKEN", status: 400 }, "invalidToken"],
    [{ code: "SESSION_NOT_FRESH", status: 403 }, "sessionNotFresh"],
    [{ code: "FAILED_TO_UNLINK_LAST_ACCOUNT", status: 400 }, "lastSignInMethod"],
    [{ status: 429 }, "rateLimited"],
    [{ status: 0 }, "network"],
    [{ status: 403, message: "Sign-up is disabled on this server." }, "signupDisabled"],
    [{ status: 500, message: "boom" }, null],
  ])("%p -> %p", (failure, key) => {
    expect(authErrorKey(failure)).toBe(key);
  });

  test("banned shows the server's reason after the generic line", () => {
    expect(authErrorMessage({ code: "BANNED_USER", status: 403, message: "Spam." }, t)).toBe("auth:errors.banned Spam.");
  });

  test("unknown errors show server text, but a bare 404 and empty text fall back to generic", () => {
    expect(authErrorMessage({ status: 500, message: "Last super admin" }, t)).toBe("Last super admin");
    expect(authErrorMessage({ status: 404, message: "Not found" }, t)).toBe("auth:errors.generic");
    expect(authErrorMessage({ status: 500 }, t)).toBe("auth:errors.generic");
  });

  test("predicates drive the resend and closed-signup states", () => {
    expect(isUnverified({ code: "EMAIL_NOT_VERIFIED", status: 403 })).toBe(true);
    expect(isUnverified({ status: 401 })).toBe(false);
    expect(isSignupDisabled({ status: 403, message: "Sign-up is disabled on this server." })).toBe(true);
  });
});

function keys(obj: Strings, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));
}

describe("strings", () => {
  test.each(["auth", "profile"])("%s has the same keys in en and id", (ns) => {
    const pair = registeredStrings().get(ns);
    expect(pair).toBeDefined();
    expect(keys(pair?.en ?? {}).sort()).toEqual(keys(pair?.id ?? {}).sort());
  });
});
