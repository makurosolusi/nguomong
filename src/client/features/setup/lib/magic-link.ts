import { readMagicToken, withoutToken } from "./token";

export interface MagicLinkDeps {
  location: { pathname: string; search: string; hash: string };
  history: { state: unknown; replaceState: (state: unknown, unused: string, url: string) => void };
  /** Trades the token for the claim cookie (POST /api/setup/token). */
  exchange: (token: string) => Promise<void>;
}

export type MagicLinkResult = { status: "none" } | { status: "ok" } | { status: "failed"; error: unknown };

/**
 * Handles `/setup?token=…`. The token leaves the address bar first, before any network call,
 * so a failed or interrupted exchange cannot leave it in history; the cookie replaces it afterwards.
 */
export async function exchangeMagicLink({ location, history, exchange }: MagicLinkDeps): Promise<MagicLinkResult> {
  const token = readMagicToken(location.search);
  if (!token) return { status: "none" };
  history.replaceState(history.state, "", withoutToken(location));
  try {
    await exchange(token);
    return { status: "ok" };
  } catch (error) {
    return { status: "failed", error };
  }
}
