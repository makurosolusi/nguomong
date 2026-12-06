import { SessionSchema, type Session } from "../../shared/session.schema";
import { queryClient } from "../lib/api-client";

export const SESSION_KEY = ["session"] as const;

/** Fetches and validates `GET /api/session`. A bad status or shape throws with the operation named. */
export async function fetchSession(): Promise<Session> {
  const res = await fetch("/api/session", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`GET /api/session failed with status ${res.status}`);
  const parsed = SessionSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error(`GET /api/session returned an unexpected shape: ${parsed.error.message}`);
  return parsed.data;
}

/** The current session, from cache while fresh (see queryClient staleTime). */
export function loadSession(): Promise<Session> {
  return queryClient.fetchQuery({ queryKey: SESSION_KEY, queryFn: fetchSession });
}

/** POSTs a session-changing endpoint, then drops the cached session so the next loader refetches it. */
export async function postAndRefresh(url: string): Promise<void> {
  const res = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" });
  if (!res.ok) throw new Error(`POST ${url} failed with status ${res.status}`);
  await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
}
