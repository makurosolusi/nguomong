import type { AnyElysia } from "elysia";
import type { AppPlugin } from "../app";
import type { AppConfig, ConfigRuntime } from "../config";
import type { AppDb } from "../db";
import type { Logger } from "../logger";
import { ApiError, errorResponse } from "../http/errors";
import { canonicalOrigin, effectiveBaseUrl } from "../http/base-url";
import { ipOf } from "../routes/context";
import { buildAuth, CLIENT_IP_HEADER, type Auth, type AuthBuildConfig, type AuthBuildDeps } from "./auth.build";
import { noClaimPort, type ClaimPort } from "./claim-port";
import { createMailer, type Mailer, type SmtpConfig } from "./mailer";

export const AUTH_BASE_PATH = "/api/auth";
const ADMIN_PREFIX = `${AUTH_BASE_PATH}/admin/`;
/** API-key management is a feature, so it is closed to pending accounts (profile, password, sessions and sign-out stay open). */
const API_KEY_PATH = new RegExp(`^${AUTH_BASE_PATH}/api-key(/|$)`);
/** Config keys whose change needs a new better-auth instance (providers, origins, signup policy, mail transport, rate limit toggle). */
export const AUTH_CONFIG_KEYS: ReadonlySet<keyof AppConfig> = new Set([
  "googleClientId", "googleClientSecret", "baseUrl", "trustProxy", "trustedOrigins", "disableSignup", "requireApproval", "rateLimitEnabled",
  "smtpHost", "smtpPort", "smtpUser", "smtpPass", "smtpFrom",
]);
/** Client-supplied address headers; better-auth would trust them, so none may reach it. */
const SPOOFABLE_HEADERS = ["x-forwarded-for", "x-real-ip", "cf-connecting-ip", "forwarded", CLIENT_IP_HEADER] as const;

export type AuthHolderConfig = AuthBuildConfig & SmtpConfig;

export interface AuthHolderDeps extends Pick<AuthBuildDeps, "secret" | "rateLimit" | "apiKeyRateLimit"> {
  db: AppDb;
  logger: Logger;
  claim?: ClaimPort;
}

/** Owns the live better-auth instance and swaps it when auth-relevant config changes; in-flight requests finish on the old one. */
export class AuthHolder {
  private auth: Auth;
  private mail: Mailer;
  private readonly claim: ClaimPort;

  private cfg: AuthHolderConfig;

  constructor(cfg: AuthHolderConfig, private readonly deps: AuthHolderDeps) {
    this.cfg = cfg;
    this.claim = deps.claim ?? noClaimPort;
    ({ auth: this.auth, mailer: this.mail } = this.build(cfg));
  }

  get current(): Auth {
    return this.auth;
  }

  /** The live mailer (swapped on SMTP changes), for notifications sent outside better-auth. */
  get mailer(): Mailer {
    return this.mail;
  }

  /** False when SMTP is not configured (mails are logged); the /dev notice reads this. */
  get smtpConfigured(): boolean {
    return this.mail.smtpConfigured;
  }

  rebuild(cfg: AuthHolderConfig): void {
    this.cfg = cfg;
    ({ auth: this.auth, mailer: this.mail } = this.build(cfg));
    this.deps.logger.info("auth rebuilt after config change", { google: !!(cfg.googleClientId && cfg.googleClientSecret), smtp: this.mail.smtpConfigured });
  }

  /** Rebuild from the runtime's fresh config whenever an auth-relevant key changes. Returns the unsubscribe function. */
  watch(runtime: ConfigRuntime): () => void {
    return runtime.onChange((change) => {
      if (change.changed.some((k) => AUTH_CONFIG_KEYS.has(k))) this.rebuild(runtime.config);
    });
  }

  /** Auth entry point. `ip` is our own client address (see `clientIp`), the only one better-auth gets to see. */
  async handler(req: Request, ip: string | undefined): Promise<Response> {
    if (new URL(req.url).pathname.startsWith(ADMIN_PREFIX)) return new Response("Not found", { status: 404 });
    const blocked = await this.claim.allowAuthRequest(req);
    if (blocked) return blocked;
    if (API_KEY_PATH.test(new URL(req.url).pathname) && (await this.isPending(req))) return errorResponse(ApiError.accountPending());
    const headers = new Headers(req.headers);
    for (const h of SPOOFABLE_HEADERS) headers.delete(h);
    headers.set(CLIENT_IP_HEADER, ip ?? "unknown");
    // Without BASE_URL better-auth derives its callback from the request URL: hand it the effective base so Google sees the redirect_uri we display.
    const base = new URL(effectiveBaseUrl({ baseUrl: this.cfg.baseUrl, trustProxy: this.cfg.trustProxy ?? false }, req));
    const origin = headers.get("origin");
    if (origin && canonicalOrigin(origin) === canonicalOrigin(base.origin)) headers.set("origin", base.origin); // 127.0.0.1 and localhost count as one origin
    const target = this.cfg.baseUrl ? req.url : new URL(`${new URL(req.url).pathname}${new URL(req.url).search}`, base);
    const safe = new Request(target, new Request(req, { headers }));
    const auth = this.auth;
    return this.claim.runInClaimContext(safe, () => auth.handler(safe));
  }

  /** True when the cookie session belongs to an account that is still waiting for approval. */
  private async isPending(req: Request): Promise<boolean> {
    const s = await this.auth.api.getSession({ headers: req.headers });
    return (s?.user as { approvalStatus?: string | null } | undefined)?.approvalStatus === "pending";
  }

  private build(cfg: AuthHolderConfig): { auth: Auth; mailer: Mailer } {
    const mailer = createMailer(cfg, this.deps.logger);
    return { auth: buildAuth(cfg, this.deps.db, { ...this.deps, claim: this.claim, mailer }), mailer };
  }
}

/** Mounts `/api/auth/*` on the app. */
export const authPlugin = (holder: AuthHolder): AppPlugin => (app: AnyElysia, ctx) => {
  app.all(`${AUTH_BASE_PATH}/*`, ({ request }) => holder.handler(request, ipOf(request, ctx)), { parse: "none" });
};
