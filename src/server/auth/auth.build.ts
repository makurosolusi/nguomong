import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import type { AppConfig } from "../config";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { authPlugins, USER_ADDITIONAL_FIELDS } from "./auth.plugins";
import { claimHooks, deleteUserOptions, requireVerifiedGoogleEmail } from "./auth.hooks";
import type { ClaimPort } from "./claim-port";
import type { Mailer } from "./mailer";

/** Header the holder sets from our own client-IP logic; the only one better-auth may read (it trusts X-Forwarded-For by default). */
export const CLIENT_IP_HEADER = "x-ngm-client-ip";

export type AuthBuildConfig = Partial<Pick<AppConfig, "trustProxy" | "requireApproval">> & Pick<AppConfig, "baseUrl" | "trustedOrigins" | "googleClientId" | "googleClientSecret" | "disableSignup" | "rateLimitEnabled">;

export interface AuthBuildDeps {
  secret: string;
  mailer: Mailer;
  claim: ClaimPort;
  /** better-auth rate limit rule for /api/auth/*: window in seconds. */
  rateLimit?: { window: number; max: number };
  /** Per-key limit of the API-key plugin. */
  apiKeyRateLimit?: { windowMs: number; max: number };
}

const DEFAULT_RATE_LIMIT = { window: 60, max: 100 };
const DEFAULT_API_KEY_RATE_LIMIT = { windowMs: 60_000, max: 60 };
const MIN_PASSWORD_LENGTH = 8;

/** Builds a better-auth instance from config. Rebuilt by AuthHolder when auth-relevant config changes. */
export function buildAuth(cfg: AuthBuildConfig, db: AppDb, deps: AuthBuildDeps) {
  const secure = cfg.baseUrl?.startsWith("https://") ?? false;
  const google = cfg.googleClientId && cfg.googleClientSecret ? { google: { clientId: cfg.googleClientId, clientSecret: cfg.googleClientSecret } } : {};
  const rl = deps.rateLimit ?? DEFAULT_RATE_LIMIT;
  const keyRl = deps.apiKeyRateLimit ?? DEFAULT_API_KEY_RATE_LIMIT;
  const mail = (kind: "verify-email" | "reset-password", subject: string) => async (d: { user: { id: string; email: string }; url: string }) => {
    await deps.mailer.send({ to: d.user.email, subject, kind, url: d.url, userId: d.user.id });
  };
  const hooks = claimHooks(deps.claim, { disableSignup: cfg.disableSignup, requireApproval: cfg.requireApproval ?? true });

  return betterAuth({
    secret: deps.secret,
    baseURL: cfg.baseUrl,
    trustedOrigins: [...new Set([cfg.baseUrl, ...cfg.trustedOrigins].filter((o): o is string => !!o))],
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      autoSignIn: true,
      sendResetPassword: mail("reset-password", "Reset your password"),
    },
    emailVerification: { sendOnSignUp: true, sendVerificationEmail: mail("verify-email", "Verify your email address") },
    socialProviders: google,
    user: { additionalFields: USER_ADDITIONAL_FIELDS, validateUserInfo: requireVerifiedGoogleEmail, deleteUser: deleteUserOptions(db) },
    plugins: authPlugins({ rateLimitWindowMs: keyRl.windowMs, rateLimitMax: keyRl.max }),
    rateLimit: { enabled: cfg.rateLimitEnabled, window: rl.window, max: rl.max, storage: "memory" },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    databaseHooks: hooks.databaseHooks,
  });
}

export type Auth = ReturnType<typeof buildAuth>;
