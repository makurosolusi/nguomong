import { z } from "zod";
import { InstanceStateSchema } from "./session.schema";

/** How this instance may be claimed: verified Google email = OWNER_EMAIL, setup token + claim cookie, or first login from loopback in development. */
export const CLAIM_MODES = ["owner_email", "token", "first_login"] as const;
export const ClaimModeSchema = z.enum(CLAIM_MODES);
export type ClaimMode = z.infer<typeof ClaimModeSchema>;

/** `GET /api/setup/state` (only while unclaimed). The token itself never appears in any response. */
export const SetupStateSchema = z.object({
  state: InstanceStateSchema,
  claimMode: ClaimModeSchema,
  /** Masked OWNER_EMAIL (`o***@example.com`), or null when unset. */
  ownerHint: z.string().nullable(),
  /** Absolute path of `setup-token.txt`, or null when the mode has no token. */
  tokenFile: z.string().nullable(),
});
export type SetupState = z.infer<typeof SetupStateSchema>;

/** Google OAuth readiness shown by the wizard. Credentials themselves are never returned. */
export const SetupGoogleSchema = z.object({
  configured: z.boolean(),
  /** True when GOOGLE_CLIENT_ID/SECRET come from flag/env/env file, so the wizard skips the Google step. */
  fromEnv: z.boolean(),
  /** Exact "Authorized redirect URI" to paste into Google Cloud Console. */
  redirectUri: z.string(),
});

export const LOCALES = ["en", "id"] as const;

/** Resumable wizard draft (`GET/PUT /api/setup/wizard`, claim cookie required). Stored server-side. */
export const WizardDraftSchema = z.object({
  appName: z.string().trim().min(1).max(80),
  baseUrl: z.string().url(),
  defaultLocale: z.enum(LOCALES),
  /** Last step the user reached, so a closed browser resumes there. */
  step: z.enum(["basics", "google", "engine", "review", "claim"]),
});
export type WizardDraft = z.infer<typeof WizardDraftSchema>;

/** `PUT /api/setup/wizard/google` body. The secret is write-only. */
export const GoogleCredentialsSchema = z.object({
  clientId: z.string().trim().min(10).max(200),
  clientSecret: z.string().trim().min(10).max(200),
});

/** `POST /api/setup/google/test` result: real call to Google's token endpoint with a dummy code. */
export const GoogleTestResultSchema = z.object({ ok: z.boolean(), message: z.string() });

/** `POST /api/setup/token` body: exchanges the one-time token for an httpOnly claim cookie (204). */
export const SetupTokenRequestSchema = z.object({ token: z.string().trim().min(16).max(200) });

/** `POST /api/setup/claim/password` body (fallback to Google). */
export const PasswordClaimSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
});

/** Successful claim: the owner is signed in and the client navigates to `redirect` (`/dev`). */
export const ClaimResultSchema = z.object({ redirect: z.string() });

/** Full setup view for the wizard; extends SetupState once a claim cookie is held. */
export const SetupViewSchema = SetupStateSchema.extend({
  claimSession: z.boolean(),
  google: SetupGoogleSchema,
  wizard: WizardDraftSchema.nullable(),
});
export type SetupView = z.infer<typeof SetupViewSchema>;
