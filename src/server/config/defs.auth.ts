import { z } from "zod";
import { base, csv, int, isUrl, type ConfigDef } from "./schema";

const url = (v: string) => isUrl(v);
const origins = { type: "list", schema: z.string().transform(csv).pipe(z.array(z.string().refine(url))), expect: "comma-separated list of URLs" } as const;
const text = { type: "string", schema: z.string().min(1), expect: "non-empty text", default: () => undefined } as const;
const flagOff = { ...base, flags: [] as string[] };

/** Accounts, claim flow, mail and headless setup. */
export const AUTH_DEFS: ConfigDef[] = [
  {
    ...flagOff, key: "betterAuthSecret", env: "BETTER_AUTH_SECRET", ...text, secret: true, restartRequired: true,
    schema: z.string().min(32), expect: "at least 32 characters", defaultHint: "generated on first run and persisted",
    description: "Signing secret for sessions.",
  },
  { ...flagOff, key: "googleClientId", env: "GOOGLE_CLIENT_ID", ...text, restartRequired: false, description: "Google OAuth client ID." },
  { ...flagOff, key: "googleClientSecret", env: "GOOGLE_CLIENT_SECRET", ...text, secret: true, restartRequired: false, description: "Google OAuth client secret." },
  {
    ...flagOff, key: "corsOrigins", env: "CORS_ORIGINS", ...origins, restartRequired: false,
    default: (_c, r) => (r.baseUrl ? [r.baseUrl] : []), defaultHint: "the base URL", description: "Origins allowed to call the API from a browser.",
  },
  {
    ...flagOff, key: "trustedOrigins", env: "TRUSTED_ORIGINS", ...origins, restartRequired: false,
    default: (_c, r) => (r.baseUrl ? [r.baseUrl] : []), defaultHint: "the base URL", description: "Origins trusted for sign-in and CSRF checks.",
  },
  {
    ...flagOff, key: "disableSignup", env: "DISABLE_SIGNUP", type: "boolean", restartRequired: false,
    schema: z.stringbool(), expect: "boolean", default: () => false, description: "Refuse new self-service sign-ups.",
  },
  {
    ...flagOff, key: "requireApproval", env: "REQUIRE_APPROVAL", type: "boolean", restartRequired: false,
    schema: z.stringbool(), expect: "boolean", default: () => true,
    description: "New sign-ups wait for an admin to approve them. Turning it off does not approve accounts already waiting.",
  },
  {
    ...flagOff, key: "rateLimitEnabled", env: "RATE_LIMIT_ENABLED", type: "boolean", restartRequired: false,
    schema: z.stringbool(), expect: "boolean", default: () => true, description: "Rate limit auth and /v1 requests.",
  },
  { ...flagOff, key: "smtpHost", env: "SMTP_HOST", ...text, restartRequired: false, description: "SMTP server for email (optional)." },
  {
    ...flagOff, key: "smtpPort", env: "SMTP_PORT", type: "integer", restartRequired: false,
    schema: int(1, 65535), expect: "integer 1-65535", default: () => undefined, description: "SMTP port.",
  },
  { ...flagOff, key: "smtpUser", env: "SMTP_USER", ...text, restartRequired: false, description: "SMTP username." },
  { ...flagOff, key: "smtpPass", env: "SMTP_PASS", ...text, secret: true, restartRequired: false, description: "SMTP password." },
  { ...flagOff, key: "smtpFrom", env: "SMTP_FROM", ...text, restartRequired: false, description: "From address for outgoing email." },
  {
    ...base, key: "ownerEmail", env: "OWNER_EMAIL", flags: ["--owner-email"], type: "list", restartRequired: false,
    schema: z.string().transform(csv).pipe(z.array(z.email())), expect: "comma-separated list of email addresses",
    default: () => [], description: "Google email(s) allowed to claim the instance.",
  },
  {
    ...base, key: "claimMode", env: "CLAIM_MODE", flags: ["--claim-mode"], type: "enum", restartRequired: false, scope: "boot",
    schema: z.enum(["auto", "owner-email", "token", "first-login"]), expect: "auto, owner-email, token or first-login",
    default: () => "auto", defaultHint: "auto (owner-email if OWNER_EMAIL is set, else token)",
    description: "How the first super_admin proves control. first-login needs development mode and TRUST_PROXY=false.",
  },
  {
    ...flagOff, key: "setupToken", env: "SETUP_TOKEN", ...text, secret: true, defaultHint: "generated on first run",
    description: "Preset the one-time setup token (automated deploys).",
  },
  { ...flagOff, key: "setupAdminEmail", env: "SETUP_ADMIN_EMAIL", type: "string", schema: z.email(), expect: "email address", default: () => undefined, description: "Headless setup: super_admin email." },
  { ...flagOff, key: "setupAdminPassword", env: "SETUP_ADMIN_PASSWORD", ...text, secret: true, description: "Headless setup: super_admin password." },
  { ...flagOff, key: "setupAdminName", env: "SETUP_ADMIN_NAME", ...text, description: "Headless setup: super_admin display name." },
  { ...flagOff, key: "setupAppName", env: "SETUP_APP_NAME", ...text, description: "Headless setup: initial app name." },
];
