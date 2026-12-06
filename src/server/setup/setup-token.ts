import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, lt } from "drizzle-orm";
import type { AppDb } from "../db";
import { claimSession, instanceState } from "../db/schema";
import { RateLimiter } from "../http/rate-limit";
import type { Logger } from "../logger";

export const TOKEN_FILE_NAME = "setup-token.txt";
export const CLAIM_COOKIE = "ngm_claim";
export const TOKEN_TTL_MS = 24 * 3600_000;
export const CLAIM_SESSION_TTL_MS = 30 * 60_000;
export const TOKEN_ATTEMPTS = 5;
export const TOKEN_ATTEMPT_WINDOW_MS = 15 * 60_000;
const TOKEN_BYTES = 32;
const GROUP = 4;
const FILE_MODE = 0o600;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

/** Per-IP limiter for token exchange: 5 attempts per 15 minutes. */
export const createTokenLimiter = () => new RateLimiter(TOKEN_ATTEMPTS, TOKEN_ATTEMPTS / (TOKEN_ATTEMPT_WINDOW_MS / 1000));

export const tokenFilePath = (dataDir: string): string => join(dataDir, TOKEN_FILE_NAME);

/** Upper-case, dashes/spaces removed, so a pasted token matches however it was grouped. */
export const normalizeToken = (t: string): string => t.replace(/[\s-]/g, "").toUpperCase();

function base32(buf: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + BASE32[(value << (5 - bits)) & 31] : out;
}

/** 32 random bytes as grouped base32 (`XXXX-XXXX-...`). */
export function generateToken(): string {
  return (base32(randomBytes(TOKEN_BYTES)).match(new RegExp(`.{1,${GROUP}}`, "g")) ?? []).join("-");
}

/** Constant-time check of `candidate` against a stored sha256 hex. Compares digests, so the length never leaks. */
export function matchesHash(candidate: string, storedHash: string | null): boolean {
  const a = Buffer.from(sha256Hex(normalizeToken(candidate)), "hex");
  const b = Buffer.from(storedHash ?? "", "hex");
  return b.length === a.length && timingSafeEqual(a, b);
}

export interface SetupTokenInfo {
  token: string;
  expiresAt: Date;
  file: string;
}

export interface EnsureTokenOptions {
  dataDir: string;
  /** SETUP_TOKEN: used verbatim (never written to disk), expiry refreshed at each boot. */
  preset?: string;
  /** Replace a still-valid token (CLI `--regenerate`). */
  force?: boolean;
  now?: Date;
}

/**
 * Makes sure a valid token exists while the instance is unclaimed: keeps the current one while it is unexpired and its file is intact,
 * otherwise generates a new one. The DB keeps only the sha256; plaintext goes to `${dataDir}/setup-token.txt` (0600). Returns null once claimed.
 */
export function ensureSetupToken(db: AppDb, o: EnsureTokenOptions): SetupTokenInfo | null {
  const now = o.now ?? new Date();
  const row = db.select().from(instanceState).where(eq(instanceState.id, 1)).get();
  if (!row || row.state === "claimed") return null;
  const file = tokenFilePath(o.dataDir);
  if (!o.preset && !o.force && row.tokenHash && row.tokenExpiresAt && row.tokenExpiresAt > now && existsSync(file)) {
    const existing = readFileSync(file, "utf8").trim();
    if (matchesHash(existing, row.tokenHash)) return { token: existing, expiresAt: row.tokenExpiresAt, file };
  }
  const token = o.preset ?? generateToken();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS);
  db.update(instanceState).set({ tokenHash: sha256Hex(normalizeToken(token)), tokenExpiresAt: expiresAt }).where(eq(instanceState.id, 1)).run();
  if (o.preset) rmSync(file, { force: true });
  else {
    writeFileSync(file, `${token}\n`, { mode: FILE_MODE });
    chmodSync(file, FILE_MODE); // writeFileSync's mode is masked by the umask and ignored for an existing file
  }
  return { token, expiresAt, file };
}

export type ExchangeResult =
  | { ok: true; cookieValue: string; expiresAt: Date }
  | { ok: false; reason: "rate_limited"; retryAfterSec: number }
  | { ok: false; reason: "invalid" };

export interface ExchangeInput {
  token: string;
  ip: string;
  userAgent?: string;
  now?: Date;
}

/** Trades the setup token for a claim session: random id (the cookie value), only its sha256 stored. Failures are logged without any token value. */
export function exchangeToken(db: AppDb, limiter: RateLimiter, logger: Logger, i: ExchangeInput): ExchangeResult {
  const now = i.now ?? new Date();
  const rate = limiter.take(i.ip);
  if (!rate.ok) {
    logger.warn("setup token attempt rate limited", { ip: i.ip });
    return { ok: false, reason: "rate_limited", retryAfterSec: rate.retryAfterSec };
  }
  const row = db.select().from(instanceState).where(eq(instanceState.id, 1)).get();
  const valid = !!row && row.state !== "claimed" && !!row.tokenExpiresAt && row.tokenExpiresAt > now && matchesHash(i.token, row.tokenHash);
  if (!valid) {
    logger.warn("setup token attempt failed", { ip: i.ip, userAgent: i.userAgent });
    return { ok: false, reason: "invalid" };
  }
  const cookieValue = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(now.getTime() + CLAIM_SESSION_TTL_MS);
  db.delete(claimSession).where(lt(claimSession.expiresAt, now)).run();
  db.insert(claimSession).values({ idHash: sha256Hex(cookieValue), expiresAt, ip: i.ip, userAgent: i.userAgent ?? null, createdAt: now }).run();
  return { ok: true, cookieValue, expiresAt };
}

/** True when `cookieValue` is a live claim session. */
export function verifyClaimSession(db: AppDb, cookieValue: string | undefined, now: Date = new Date()): boolean {
  if (!cookieValue) return false;
  const row = db.select({ e: claimSession.expiresAt }).from(claimSession).where(eq(claimSession.idHash, sha256Hex(cookieValue))).get();
  return !!row && row.e > now;
}

/** `Set-Cookie` value for the claim cookie. Lax so it survives Google's top-level redirect back to the callback. */
export function claimCookieHeader(value: string, o: { secure: boolean; maxAgeSec?: number }): string {
  const maxAge = o.maxAgeSec ?? CLAIM_SESSION_TTL_MS / 1000;
  return `${CLAIM_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${o.secure ? "; Secure" : ""}`;
}

/** Extracts the claim cookie value from a request. */
export function readClaimCookie(req: Request): string | undefined {
  return new RegExp(`(?:^|;\\s*)${CLAIM_COOKIE}=([^;]+)`).exec(req.headers.get("cookie") ?? "")?.[1];
}
