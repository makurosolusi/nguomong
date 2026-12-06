import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { queryClient } from "../../lib/api-client";
import { SESSION_KEY } from "../../routes/session";
import type { AuthFailure } from "./auth.errors";

/** better-auth browser client (same origin, `/api/auth`). The plugin types our extra user columns (USER_ADDITIONAL_FIELDS on the server). */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields({ user: { locale: { type: "string", required: false }, theme: { type: "string", required: false } } })],
});

type ClientResult<T> = { data: T | null; error: { code?: string; message?: string; status: number } | null };

export type AuthResult<T> = { ok: true; data: T } | { ok: false; failure: AuthFailure };

/** Normalises a better-auth `{data, error}` result; a thrown network error becomes a failure with status 0. */
export async function callAuth<T>(call: () => Promise<ClientResult<T>>): Promise<AuthResult<T>> {
  try {
    const { data, error } = await call();
    if (error || data === null) return { ok: false, failure: { code: error?.code, message: error?.message, status: error?.status ?? 0 } };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, failure: { status: 0, message: e instanceof Error ? e.message : undefined } };
  }
}

/** Drops the cached `/api/session` so the next route loader sees the new sign-in state or profile. */
export function refreshSession(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: SESSION_KEY });
}
