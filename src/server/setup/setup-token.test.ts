import { existsSync, readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, test } from "bun:test";
import { schema } from "../db";
import { getInstance } from "./instance.service";
import { maskEmail, ownerHint, resolveClaimMode } from "./claim-mode";
import {
  CLAIM_SESSION_TTL_MS, createTokenLimiter, ensureSetupToken, exchangeToken, generateToken, matchesHash, normalizeToken, TOKEN_ATTEMPTS, TOKEN_TTL_MS, verifyClaimSession,
} from "./setup-token";
import { boot, cleanup, lines, logger } from "./setup.fixtures";

afterEach(cleanup);
const tokenOf = (b: ReturnType<typeof boot>, o: { force?: boolean; now?: Date; preset?: string } = {}) => ensureSetupToken(b.db, { dataDir: b.dir, ...o }) as NonNullable<ReturnType<typeof ensureSetupToken>>;

describe("token generation", () => {
  test("32 bytes of entropy in readable groups", () => {
    const t = generateToken();
    expect(t).toMatch(/^([A-Z2-7]{4}-)+[A-Z2-7]{1,4}$/);
    expect(normalizeToken(t)).toHaveLength(52); // ceil(256 / 5) base32 characters
    expect(generateToken()).not.toBe(t);
  });

  test("DB keeps only the sha256, the file is 0600, a second call reuses the token", () => {
    const b = boot();
    const t = tokenOf(b);
    const row = getInstance(b.db);
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(t.token);
    expect(readFileSync(t.file, "utf8").trim()).toBe(t.token);
    expect(statSync(t.file).mode & 0o777).toBe(0o600);
    expect(tokenOf(b).token).toBe(t.token);
  });

  test("expires after 24h and is regenerated; --regenerate replaces a valid one", () => {
    const b = boot();
    const t = tokenOf(b);
    expect(t.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(TOKEN_TTL_MS);
    const later = tokenOf(b, { now: new Date(Date.now() + TOKEN_TTL_MS + 1000) });
    expect(later.token).not.toBe(t.token);
    expect(tokenOf(b, { force: true }).token).not.toBe(later.token);
    expect(matchesHash(t.token, getInstance(b.db)?.tokenHash ?? null)).toBe(false);
  });

  test("SETUP_TOKEN preset is used verbatim and never written to disk", () => {
    const b = boot();
    const t = tokenOf(b, { preset: "preset-token-value-1234567890" });
    expect(t.token).toBe("preset-token-value-1234567890");
    expect(matchesHash("PRESET-TOKEN-VALUE-1234567890", getInstance(b.db)?.tokenHash ?? null)).toBe(true);
    expect(existsSync(t.file)).toBe(false);
  });
});

describe("verification", () => {
  test("constant-time compare: case/grouping-insensitive match, wrong or missing hash fails", () => {
    const b = boot();
    const t = tokenOf(b);
    const hash = getInstance(b.db)?.tokenHash ?? null;
    expect(matchesHash(t.token, hash)).toBe(true);
    expect(matchesHash(t.token.toLowerCase().replaceAll("-", " "), hash)).toBe(true);
    expect(matchesHash(`${t.token}A`, hash)).toBe(false);
    expect(matchesHash("", hash)).toBe(false);
    expect(matchesHash(t.token, null)).toBe(false);
  });

  test("5 attempts per IP then 429-style refusal; failures are logged without token values", () => {
    const b = boot();
    tokenOf(b);
    const limiter = createTokenLimiter();
    const guess = (ip: string) => exchangeToken(b.db, limiter, logger, { token: "WRONG-TOKEN-SECRET-GUESS", ip });
    for (let i = 0; i < TOKEN_ATTEMPTS; i++) expect(guess("2.2.2.2")).toEqual({ ok: false, reason: "invalid" });
    expect(guess("2.2.2.2")).toMatchObject({ ok: false, reason: "rate_limited" });
    expect(guess("3.3.3.3")).toEqual({ ok: false, reason: "invalid" });
    const log = lines.join("\n");
    expect(log).toContain("setup token attempt failed");
    expect(log).not.toContain("WRONG-TOKEN-SECRET-GUESS");
  });

  test("expired token is refused", () => {
    const b = boot();
    const t = tokenOf(b);
    const r = exchangeToken(b.db, createTokenLimiter(), logger, { token: t.token, ip: "1.1.1.1", now: new Date(Date.now() + TOKEN_TTL_MS + 1000) });
    expect(r).toEqual({ ok: false, reason: "invalid" });
  });

  test("claim session: only the hash is stored, it expires after 30 minutes", () => {
    const b = boot();
    const t = tokenOf(b);
    const r = exchangeToken(b.db, createTokenLimiter(), logger, { token: t.token, ip: "1.1.1.1" });
    if (!r.ok) throw new Error("exchange failed");
    expect(JSON.stringify(b.db.select().from(schema.claimSession).all())).not.toContain(r.cookieValue);
    expect(verifyClaimSession(b.db, r.cookieValue)).toBe(true);
    expect(verifyClaimSession(b.db, r.cookieValue, new Date(Date.now() + CLAIM_SESSION_TTL_MS + 1000))).toBe(false);
    expect(verifyClaimSession(b.db, "forged")).toBe(false);
    expect(verifyClaimSession(b.db, undefined)).toBe(false);
  });
});

describe("claim mode", () => {
  const cfg = { nodeEnv: "production", trustProxy: false } as const;
  test("explicit mode wins, else owner_email when owners exist, else token", () => {
    expect(resolveClaimMode({ ...cfg, claimMode: "auto" }, ["a@b.co"])).toBe("owner_email");
    expect(resolveClaimMode({ ...cfg, claimMode: "auto" }, [])).toBe("token");
    expect(resolveClaimMode({ ...cfg, claimMode: "token" }, ["a@b.co"])).toBe("token");
    expect(resolveClaimMode({ ...cfg, claimMode: "first-login" }, [])).toBe("first_login");
  });

  test("owner hint masks every address", () => {
    expect(maskEmail("kevin@gmail.com")).toBe("k***@gmail.com");
    expect(ownerHint(["kevin@gmail.com", "ana@x.id"])).toBe("k***@gmail.com, a***@x.id");
    expect(ownerHint([])).toBeNull();
  });
});
