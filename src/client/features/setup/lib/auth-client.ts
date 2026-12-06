import { createAuthClient } from "better-auth/client";

/** Where Google sends the owner after a successful claim (the welcome checklist lives here). */
export const CLAIM_CALLBACK_URL = "/dev";

/** Starts the Google claim (`POST /api/auth/sign-in/social`); better-auth then redirects the browser to Google. */
export async function startGoogleClaim(): Promise<void> {
  const client = createAuthClient({ baseURL: location.origin });
  const { error } = await client.signIn.social({ provider: "google", callbackURL: CLAIM_CALLBACK_URL });
  if (error) throw new Error(error.message || `Google sign-in failed (${error.status})`);
}
