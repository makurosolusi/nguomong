/** What a failed better-auth call carries: the machine code (when the server sent one), HTTP status and server text. */
export interface AuthFailure {
  code?: string;
  status: number;
  message?: string;
}

type Translate = (key: string) => string;

const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;

/** Server codes (better-auth `BASE_ERROR_CODES`) mapped to keys under `errors.*` in the auth strings. */
const CODE_KEYS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  EMAIL_NOT_VERIFIED: "emailNotVerified",
  BANNED_USER: "banned",
  USER_ALREADY_EXISTS: "emailTaken",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "emailTaken",
  PASSWORD_TOO_SHORT: "passwordTooShort",
  PASSWORD_TOO_LONG: "passwordTooLong",
  INVALID_TOKEN: "invalidToken",
  INVALID_PASSWORD: "wrongPassword",
  SESSION_NOT_FRESH: "sessionNotFresh",
  FAILED_TO_UNLINK_LAST_ACCOUNT: "lastSignInMethod",
  SOCIAL_ACCOUNT_ALREADY_LINKED: "alreadyLinked",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "noPassword",
};

/** Error key for a failure; `null` when the server text is the best explanation (custom hook errors). */
export function authErrorKey(f: AuthFailure): string | null {
  const byCode = f.code ? CODE_KEYS[f.code] : undefined;
  if (byCode) return byCode;
  if (f.status === HTTP_TOO_MANY) return "rateLimited";
  if (f.status === 0) return "network";
  if (f.message && /sign-?up is disabled/i.test(f.message)) return "signupDisabled";
  return null;
}

/** Message for a failure: the mapped translation, else the server text, else a generic line. `ns` is the strings namespace. */
export function authErrorMessage(f: AuthFailure, t: Translate, ns = "auth"): string {
  const key = authErrorKey(f);
  // Banned users get the server text too: it carries the ban reason.
  if (key === "banned" && f.message) return `${t(`${ns}:errors.banned`)} ${f.message}`;
  if (key) return t(`${ns}:errors.${key}`);
  return f.message && f.status !== HTTP_NOT_FOUND ? f.message : t(`${ns}:errors.generic`);
}

/** True when the account must verify its email first (offer a resend). */
export const isUnverified = (f: AuthFailure) => authErrorKey(f) === "emailNotVerified";
/** True when the server says sign-up is turned off. */
export const isSignupDisabled = (f: AuthFailure) => authErrorKey(f) === "signupDisabled";
