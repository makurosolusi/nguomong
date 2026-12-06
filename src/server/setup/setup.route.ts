import { resolve } from "node:path";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { AnyElysia } from "elysia";
import {
  GoogleCredentialsSchema, PasswordClaimSchema, SetupTokenRequestSchema, WizardDraftSchema,
  type ClaimMode, type SetupView, type WizardDraft,
} from "../../shared/setup.schema";
import { InstanceStateSchema } from "../../shared/session.schema";
import type { AppPlugin } from "../app";
import type { AuthHolder } from "../auth/auth.holder";
import type { AppConfig, ConfigRuntime } from "../config";
import { instanceState, user as userTable } from "../db/schema";
import type { AppDb } from "../db";
import { parseBody } from "../guards/request.parse";
import { clientIp, isLocalRequest, isLoopback } from "../http/auth";
import { effectiveBaseUrl, googleRedirectUri } from "../http/base-url";
import { ApiError, jsonResponse } from "../http/errors";
import type { RateLimiter } from "../http/rate-limit";
import type { Logger } from "../logger";
import { assetsEvents } from "../routes/ops.route";
import { ipOf, type ApiContext } from "../routes/context";
import { DbSettingsStore, SettingsError, settingsView, updateSetting } from "../settings";
import { ALREADY_CLAIMED_MESSAGE, type InstanceClaimPort } from "./claim.hooks";
import { firstLoginPermitted, ownerHint } from "./claim-mode";
import { claimWithPassword } from "./headless";
import { getInstance, isClaimed } from "./instance.service";
import { claimCookieHeader, exchangeToken, readClaimCookie, tokenFilePath, verifyClaimSession } from "./setup-token";

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_TEST_TIMEOUT_MS = 8_000;
/** Where the owner lands after the claim (the developer console). */
const CLAIM_REDIRECT = "/dev";
const SETTING_STATUS = { unknown: 404, locked: 409, boot: 409, invalid: 400 } as const;

export interface SetupRouteDeps {
  db: AppDb;
  runtime: ConfigRuntime;
  claim: InstanceClaimPort;
  holder: Pick<AuthHolder, "current">;
  /** Per-IP limiter for token exchange (`createTokenLimiter`). */
  tokenLimiter: RateLimiter;
  logger: Logger;
  /** Injected in tests; defaults to the global fetch. */
  fetch?: typeof fetch;
}

const notFound = () => new ApiError(404, "invalid_request_error", "not_found", "Route not found.");

function readDraft(db: AppDb): WizardDraft | null {
  try {
    const r = WizardDraftSchema.safeParse(JSON.parse(getInstance(db)?.wizardJson ?? "null"));
    return r.success ? r.data : null;
  } catch {
    return null; // a corrupt draft is treated as no draft; the wizard starts over
  }
}

/** Outcome of Google's token endpoint for a dummy code: invalid_grant proves the credentials are accepted. */
function googleVerdict(status: number, body: { error?: string; error_description?: string }): { ok: boolean; message: string } {
  if (body.error === "invalid_grant") return { ok: true, message: "Google accepted these credentials." };
  if (body.error === "invalid_client") return { ok: false, message: "Google rejected the client ID or secret (invalid_client)." };
  return { ok: false, message: `Google answered ${status} ${body.error ?? "unexpected response"}${body.error_description ? `: ${body.error_description}` : ""}.` };
}

/** `/api/setup/*`: first-run claim flow. Every route answers 404 once the instance is claimed. */
export const setupRoutes = (d: SetupRouteDeps): AppPlugin => (app: AnyElysia, ctx: ApiContext) => {
  const { db, runtime, claim, holder, logger } = d;
  const doFetch = d.fetch ?? fetch;
  const cfg = (): AppConfig => runtime.config;
  const secure = () => cfg().baseUrl?.startsWith("https://") ?? false;

  /** Throws 404 once claimed (setup APIs are disabled for good). */
  const open = () => {
    if (isClaimed(db)) throw notFound();
  };
  /** A live claim cookie, or the development first-login exception (direct loopback peer). */
  const hasAccess = (req: Request): boolean =>
    verifyClaimSession(db, readClaimCookie(req)) || (claim.mode() === "first_login" && firstLoginPermitted(cfg(), isLocalRequest(req, ctx.socketIp(req)) ? ctx.socketIp(req) : undefined));
  const requireAccess = (req: Request) => {
    open();
    if (!hasAccess(req)) throw new ApiError(401, "invalid_request_error", "claim_session_required", "Open the setup link first to start a setup session.");
  };
  /** Claim address: a request with proxy headers (same-host tunnel) never reports the loopback peer, or first_login would accept it. */
  const claimIp = (req: Request): string | undefined => {
    if (isLocalRequest(req, ctx.socketIp(req))) return ipOf(req, ctx);
    const ip = clientIp(req, ctx.socketIp(req), true);
    return isLoopback(ip) ? "proxied" : ip;
  };
  /** Makes the draft's base URL effective for auth at once (the Google redirect URI must match before the claim); an env-locked BASE_URL wins. */
  const applyDraftBaseUrl = async (request: Request, baseUrl: string) => {
    const lock = settingsView(runtime).find((s) => s.key === "baseUrl")?.lockedBy;
    if (lock || baseUrl === cfg().baseUrl) return;
    const actor = { db, userId: null, ip: ipOf(request, ctx), userAgent: request.headers.get("user-agent") ?? undefined };
    try {
      await updateSetting(runtime, new DbSettingsStore(db), "BASE_URL", baseUrl, actor);
    } catch (e) {
      if (!(e instanceof SettingsError)) throw e;
      logger.warn("wizard base URL not applied to auth", { code: e.code }); // the draft is still saved; finishClaim re-checks it
    }
  };
  const googleLock = () => settingsView(runtime).find((s) => s.key === "googleClientId")?.lockedBy ?? null;

  app
    .get("/api/setup/state", ({ request }) => {
      open();
      const c = cfg();
      const mode: ClaimMode = claim.mode();
      const access = hasAccess(request);
      const wizard = access ? readDraft(db) : null;
      const view: SetupView = {
        state: InstanceStateSchema.catch("unclaimed").parse(getInstance(db)?.state),
        claimMode: mode,
        ownerHint: ownerHint(claim.ownerEmails()),
        tokenFile: mode === "token" && !c.setupToken ? resolve(tokenFilePath(c.dataDir)) : null,
        claimSession: access,
        google: { configured: !!(c.googleClientId && c.googleClientSecret), fromEnv: googleLock() !== null, redirectUri: googleRedirectUri(effectiveBaseUrl(c, request, wizard?.baseUrl)) },
        wizard,
      };
      return jsonResponse(view, 200, { "Cache-Control": "no-store" });
    })
    .post("/api/setup/token", async ({ request }) => {
      open();
      const { token } = await parseBody(request, SetupTokenRequestSchema);
      const r = exchangeToken(db, d.tokenLimiter, logger, { token, ip: ipOf(request, ctx) ?? "unknown", userAgent: request.headers.get("user-agent") ?? undefined });
      if (!r.ok) {
        if (r.reason === "rate_limited") throw ApiError.rateLimited(r.retryAfterSec);
        throw new ApiError(401, "invalid_request_error", "invalid_setup_token", "That setup token is not valid or has expired.");
      }
      return new Response(null, { status: 204, headers: { "Set-Cookie": claimCookieHeader(r.cookieValue, { secure: secure() }), "Cache-Control": "no-store" } });
    })
    .get("/api/setup/wizard", ({ request }) => {
      requireAccess(request);
      return jsonResponse(readDraft(db), 200, { "Cache-Control": "no-store" });
    })
    .put("/api/setup/wizard", async ({ request }) => {
      requireAccess(request);
      const draft = await parseBody(request, WizardDraftSchema);
      db.update(instanceState).set({ wizardJson: JSON.stringify(draft) }).where(eq(instanceState.id, 1)).run();
      await applyDraftBaseUrl(request, draft.baseUrl);
      return jsonResponse(draft);
    })
    .put("/api/setup/wizard/google", async ({ request }) => {
      requireAccess(request);
      const { clientId, clientSecret } = await parseBody(request, GoogleCredentialsSchema);
      const actor = { db, userId: null, ip: ipOf(request, ctx), userAgent: request.headers.get("user-agent") ?? undefined };
      const store = new DbSettingsStore(db);
      try {
        // updateSetting refuses env-locked keys, saves, reloads the runtime (which rebuilds auth) and audits without the secret.
        await updateSetting(runtime, store, "GOOGLE_CLIENT_ID", clientId, actor);
        await updateSetting(runtime, store, "GOOGLE_CLIENT_SECRET", clientSecret, actor);
      } catch (e) {
        if (e instanceof SettingsError) throw new ApiError(SETTING_STATUS[e.code], "invalid_request_error", `setting_${e.code}`, e.message);
        throw e;
      }
      return new Response(null, { status: 204 });
    })
    .post("/api/setup/google/test", async ({ request }) => {
      requireAccess(request);
      const c = cfg();
      if (!c.googleClientId || !c.googleClientSecret) return jsonResponse({ ok: false, message: "Save the Google client ID and secret first." });
      const redirectUri = googleRedirectUri(effectiveBaseUrl(c, request, readDraft(db)?.baseUrl));
      try {
        const res = await doFetch(GOOGLE_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "authorization_code", code: "nguomong-setup-check", client_id: c.googleClientId, client_secret: c.googleClientSecret, redirect_uri: redirectUri }),
          signal: AbortSignal.timeout(GOOGLE_TEST_TIMEOUT_MS),
        });
        return jsonResponse(googleVerdict(res.status, (await res.json().catch(() => ({}))) as { error?: string; error_description?: string }));
      } catch (e) {
        logger.warn("google credential test failed", { error: e instanceof Error ? e.message : String(e) });
        const timedOut = e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");
        return jsonResponse({ ok: false, message: timedOut ? "Google did not answer in time. Check the server's internet access and retry." : "Could not reach Google. Check the server's internet access and retry." });
      }
    })
    .post("/api/setup/claim/password", async ({ request }) => {
      requireAccess(request);
      const body = await parseBody(request, PasswordClaimSchema);
      const cookieValid = verifyClaimSession(db, readClaimCookie(request));
      const headers = new Headers({ "Cache-Control": "no-store" });
      try {
        await claimWithPassword(holder, claim, { ...body, init: { method: "password", cookieValid, ip: claimIp(request), ua: request.headers.get("user-agent") ?? undefined } });
        // A sign-up that lands right after someone else's claim succeeds as a plain user (the create hook only refuses *during* a claim): it must not be treated as the owner.
        const owner = db.select({ email: userTable.email }).from(userTable).where(eq(userTable.id, getInstance(db)?.ownerUserId ?? "")).get();
        if (owner?.email !== body.email.toLowerCase()) throw new ApiError(409, "invalid_request_error", "already_claimed", ALREADY_CLAIMED_MESSAGE);
        // The claim is committed; sign in as the new owner to obtain the session cookie.
        const login = await holder.current.api.signInEmail({ body: { email: body.email, password: body.password }, returnHeaders: true });
        for (const c of login.headers.getSetCookie()) headers.append("Set-Cookie", c);
      } catch (e) {
        if (e instanceof APIError) {
          if (e.message === ALREADY_CLAIMED_MESSAGE) throw new ApiError(409, "invalid_request_error", "already_claimed", ALREADY_CLAIMED_MESSAGE);
          throw new ApiError(e.statusCode === 403 ? 403 : 400, "invalid_request_error", "claim_refused", e.message);
        }
        throw e;
      }
      headers.append("Set-Cookie", claimCookieHeader("", { secure: secure(), maxAgeSec: 0 })); // the claim session is spent
      const res = jsonResponse({ redirect: CLAIM_REDIRECT });
      for (const [k, v] of headers) if (k !== "set-cookie") res.headers.set(k, v);
      for (const c of headers.getSetCookie()) res.headers.append("Set-Cookie", c);
      return res;
    })
    .get("/api/setup/assets/events", ({ request }) => {
      requireAccess(request);
      return assetsEvents(ctx, request.signal);
    })
    .post("/api/setup/assets/pull", ({ request }) => {
      requireAccess(request);
      return jsonResponse({ started: ctx.state.startPull?.() ?? false }, 202);
    });
};
