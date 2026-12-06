import { existsSync } from "node:fs";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { listAudit } from "../audit";
import { schema } from "../db";
import { runWithClaim } from "./claim-context";
import { ALREADY_CLAIMED_MESSAGE } from "./claim.hooks";
import { claimWithPassword, runHeadlessClaim } from "./headless";
import { getInstance, holdsLease, releaseLease, takeLease } from "./instance.service";
import { claimCookieHeader, ensureSetupToken, exchangeToken, createTokenLimiter, readClaimCookie } from "./setup-token";
import { boot, cleanup, lines, logger, PASSWORD, signUp } from "./setup.fixtures";

afterEach(cleanup);

type Booted = ReturnType<typeof boot>;
const users = (db: Booted["db"]) => db.select().from(schema.user).all();
const roleOf = (db: Booted["db"], email: string) => db.select().from(schema.user).where(eq(schema.user.email, email)).get()?.role;
const pwClaim = (b: Booted, email: string, over: Partial<{ method: "password" | "cli"; cookieValid: boolean; ip: string }> = {}) =>
  claimWithPassword(b.holder, b.claim, { email, name: "N", password: PASSWORD, init: { method: over.method ?? "cli", cookieValid: over.cookieValid ?? false, ip: over.ip } });
const social = (path = "/api/auth/sign-in/social", headers: Record<string, string> = {}) => new Request(`http://localhost:3000${path}`, { method: "POST", headers });

describe("atomic claim", () => {
  test("two concurrent claims produce exactly one super_admin", async () => {
    const b = boot();
    const results = await Promise.allSettled([pwClaim(b, "a@example.com"), pwClaim(b, "b@example.com")]);
    expect(users(b.db).filter((u) => u.role === "super_admin")).toHaveLength(1);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
    const inst = getInstance(b.db);
    expect(inst?.state).toBe("claimed");
    expect(inst?.ownerUserId).toBe(users(b.db).find((u) => u.role === "super_admin")?.id as string);
    expect(listAudit(b.db, { action: "instance.claimed" }).items).toHaveLength(1);
  });

  test("lease: one winner, release frees it, a lapsed lease can be retaken", () => {
    const { db } = boot();
    const first = takeLease(db);
    expect(first).toBeString();
    expect(takeLease(db)).toBeNull();
    expect(holdsLease(db, first as string)).toBe(true);
    releaseLease(db, first as string);
    const second = takeLease(db) as string;
    expect(second).toBeString();
    expect(takeLease(db, new Date(Date.now() + 61_000))).toBeString();
    expect(holdsLease(db, second)).toBe(false);
  });

  test("claim commits settings, audit row, owner and clears token + claim sessions + token file", async () => {
    const b = boot();
    const t = ensureSetupToken(b.db, { dataDir: b.dir }) as { token: string; file: string };
    const ex = exchangeToken(b.db, createTokenLimiter(), logger, { token: t.token, ip: "1.1.1.1" });
    expect(ex.ok).toBe(true);
    b.db.update(schema.instanceState).set({ wizardJson: JSON.stringify({ appName: "Suara", baseUrl: "https://x.test", defaultLocale: "id", step: "claim" }) }).run();
    await pwClaim(b, "o@example.com", { method: "password", cookieValid: true, ip: "1.1.1.1" });
    const inst = getInstance(b.db);
    expect([inst?.state, inst?.claimMethod, inst?.tokenHash]).toEqual(["claimed", "password", null]);
    expect(b.db.select().from(schema.claimSession).all()).toHaveLength(0);
    expect(existsSync(t.file)).toBe(false);
    expect(Object.fromEntries(b.db.select().from(schema.settings).all().map((s) => [s.key, s.value]))).toEqual({ APP_NAME: "Suara", BASE_URL: "https://x.test", DEFAULT_LOCALE: "id" });
    const row = listAudit(b.db, { action: "instance.claimed" }).items[0];
    expect(row?.data).toMatchObject({ method: "password", ip: "1.1.1.1" });
  });
});

describe("eligibility", () => {
  test("owner_email: matching verified Google email becomes super_admin, mismatch is refused and leaves no lease", async () => {
    const b = boot({ ownerEmail: ["Owner@Example.com"] });
    const ctx = { method: "google" as const, cookieValid: false, ip: "9.9.9.9" };
    await expect(runWithClaim(ctx, () => b.claim.beforeUserCreate({ email: "x@example.com", emailVerified: true }, null))).rejects.toThrow("not the owner");
    await expect(runWithClaim(ctx, () => b.claim.beforeUserCreate({ email: "owner@example.com", emailVerified: false }, null))).rejects.toThrow();
    expect(getInstance(b.db)?.state).toBe("unclaimed");
    await expect(runWithClaim({ ...ctx }, () => b.claim.beforeUserCreate({ email: "owner@example.com", emailVerified: true }, null))).resolves.toEqual({ role: "super_admin" });
  });

  test("owner_email: a password claim creates no user", async () => {
    const b = boot({ ownerEmail: ["owner@example.com"] });
    await expect(pwClaim(b, "owner@example.com", { method: "password", cookieValid: true })).rejects.toThrow();
    expect(users(b.db)).toHaveLength(0);
    expect(getInstance(b.db)?.state).toBe("unclaimed");
  });

  test("token mode: no valid claim cookie creates no user", async () => {
    const b = boot();
    await expect(pwClaim(b, "a@example.com", { method: "password", cookieValid: false })).rejects.toThrow();
    expect(users(b.db)).toHaveLength(0);
  });

  test("owner emails pre-registered in the DB count like OWNER_EMAIL", () => {
    const b = boot();
    expect(b.claim.mode()).toBe("token");
    b.db.insert(schema.settings).values({ key: "OWNER_EMAIL", value: "me@gmail.com" }).run();
    expect(b.claim.mode()).toBe("owner_email");
    expect(b.claim.ownerEmails()).toEqual(["me@gmail.com"]);
  });

  test("first_login: loopback in development works, non-loopback and production are refused", async () => {
    const dev = boot({ claimMode: "first-login", nodeEnv: "development" });
    await expect(pwClaim(dev, "a@example.com", { method: "password", ip: "8.8.8.8" })).rejects.toThrow();
    expect(users(dev.db)).toHaveLength(0);
    await pwClaim(dev, "a@example.com", { method: "password", ip: "127.0.0.1" });
    expect(roleOf(dev.db, "a@example.com")).toBe("super_admin");

    const prod = boot({ claimMode: "first-login", nodeEnv: "production" });
    await expect(pwClaim(prod, "a@example.com", { method: "password", ip: "127.0.0.1" })).rejects.toThrow();
    expect(users(prod.db)).toHaveLength(0);
    const proxied = boot({ claimMode: "first-login", nodeEnv: "development", trustProxy: true });
    await expect(pwClaim(proxied, "a@example.com", { method: "password", ip: "127.0.0.1" })).rejects.toThrow();
  });
});

describe("allowAuthRequest while unclaimed", () => {
  test("only social sign-in and callback pass, and only for an eligible claimer", async () => {
    const owner = boot({ ownerEmail: ["o@example.com"] });
    expect(await owner.claim.allowAuthRequest(social())).toBeUndefined();
    expect(await owner.claim.allowAuthRequest(new Request("http://localhost:3000/api/auth/callback/google"))).toBeUndefined();
    expect((await owner.claim.allowAuthRequest(social("/api/auth/sign-up/email")))?.status).toBe(403);
    expect((await signUp(owner.holder, "a@example.com")).status).toBe(403);

    const tok = boot();
    expect((await tok.claim.allowAuthRequest(social()))?.status).toBe(403);
    const t = ensureSetupToken(tok.db, { dataDir: tok.dir }) as { token: string };
    const ex = exchangeToken(tok.db, createTokenLimiter(), logger, { token: t.token, ip: "1.1.1.1" });
    const cookie = claimCookieHeader(ex.ok ? ex.cookieValue : "", { secure: false }).split(";")[0] as string;
    expect(await tok.claim.allowAuthRequest(social("/api/auth/sign-in/social", { cookie }))).toBeUndefined();
    expect(readClaimCookie(social("/", { cookie }))).toBeString();

    const first = boot({ claimMode: "first-login", nodeEnv: "development" });
    expect(await first.claim.allowAuthRequest(social())).toBeUndefined();
    expect((await first.claim.allowAuthRequest(social("/api/auth/sign-in/social", { "x-forwarded-for": "1.2.3.4" })))?.status).toBe(403);
  });
});

describe("after the claim", () => {
  test("OWNER_EMAIL login no longer grants roles, token and CLI claim are closed, auth is open", async () => {
    const b = boot({ ownerEmail: ["o@example.com"] });
    await pwClaim(b, "admin@example.com");
    expect(ensureSetupToken(b.db, { dataDir: b.dir })).toBeNull();
    expect(await b.claim.allowAuthRequest(social("/api/auth/sign-in/email"))).toBeUndefined();
    expect((await signUp(b.holder, "o@example.com")).status).toBe(200);
    expect(roleOf(b.db, "o@example.com")).toBe("user");
    await expect(runWithClaim({ method: "google", cookieValid: false }, () => b.claim.beforeUserCreate({ email: "o@example.com", emailVerified: true }, null))).rejects.toThrow(ALREADY_CLAIMED_MESSAGE); // a claim attempt straddling someone else's claim is refused, never downgraded to a plain user
    expect(users(b.db).filter((u) => u.role === "super_admin")).toHaveLength(1);
  });
});

describe("headless", () => {
  test("claims once from env values, is idempotent, never logs the password", async () => {
    const b = boot();
    const config = { setupAdminEmail: "root@example.com", setupAdminPassword: PASSWORD, setupAdminName: "Root", setupAppName: "Suara" };
    const deps = { db: b.db, holder: b.holder, claim: b.claim, config, logger };
    expect(await runHeadlessClaim(deps)).toBe("claimed");
    expect(await runHeadlessClaim(deps)).toBe("already_claimed");
    expect(roleOf(b.db, "root@example.com")).toBe("super_admin");
    expect(getInstance(b.db)?.claimMethod).toBe("headless");
    expect(b.db.select().from(schema.settings).where(eq(schema.settings.key, "APP_NAME")).get()?.value).toBe("Suara");
    expect(lines.join("\n")).not.toContain(PASSWORD);
    expect(lines.join("\n")).not.toContain("root@example.com"); // Rule 12: the claim log carries the user id, not the email
    expect(lines.find((l) => l.includes("claimed by headless setup"))).toContain(getInstance(b.db)?.ownerUserId as string);
  });

  test("not configured does nothing", async () => {
    const b = boot();
    expect(await runHeadlessClaim({ db: b.db, holder: b.holder, claim: b.claim, config: {}, logger })).toBe("not_configured");
    expect(getInstance(b.db)?.state).toBe("unclaimed");
  });

  test("a weak password fails with context and frees the lease for a retry", async () => {
    const b = boot();
    const config = { setupAdminEmail: "root@example.com", setupAdminPassword: "short" };
    await expect(runHeadlessClaim({ db: b.db, holder: b.holder, claim: b.claim, config, logger })).rejects.toThrow("headless claim for root@example.com failed");
    expect(users(b.db)).toHaveLength(0);
    await pwClaim(b, "ok@example.com");
    expect(roleOf(b.db, "ok@example.com")).toBe("super_admin");
  });
});
