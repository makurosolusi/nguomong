/** Path Google redirects back to; the server's redirect URI is the base URL plus this. */
const GOOGLE_CALLBACK_PATH = "/api/auth/callback/google";
const LOOPBACK_IPS = new Set(["127.0.0.1", "[::1]"]);

/** `origin` with a loopback IP renamed `localhost` (Google treats them as different hosts; clients register `localhost`). */
export function canonicalOrigin(origin: string): string {
  const u = new URL(origin);
  if (LOOPBACK_IPS.has(u.hostname)) u.hostname = "localhost";
  return u.origin;
}

/** The base URL behind the server's redirect URI. */
export const baseUrlOfRedirectUri = (redirectUri: string): string => redirectUri.replace(GOOGLE_CALLBACK_PATH, "");

/** True when the page was opened at another origin than the base URL (Google would send the user back to the base URL's host). */
export function originDiffers(baseUrl: string, pageOrigin: string = location.origin): boolean {
  try {
    return new URL(baseUrl).origin !== pageOrigin;
  } catch {
    return false;
  }
}

/**
 * Moves a page opened at a loopback IP to the base URL's origin when that origin is the same server under its `localhost` name
 * (a public base URL is left alone), so the OAuth state and claim cookies and the callback share one host.
 * Returns true when the browser is navigating away (the caller must stop).
 */
export function redirectToBaseOrigin(baseUrl: string, here: Location = location): boolean {
  if (!LOOPBACK_IPS.has(here.hostname) || !originDiffers(baseUrl, here.origin) || canonicalOrigin(here.origin) !== canonicalOrigin(baseUrl)) return false;
  here.replace(`${new URL(baseUrl).origin}${here.pathname}${here.search}${here.hash}`);
  return true;
}
