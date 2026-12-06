import { redirect, type LoaderFunctionArgs } from "react-router";
import type { Session } from "../../shared/session.schema";
import { decideAccess, type AccessRule } from "./access";
import { loadSession } from "./session";

/** Builds a loader that applies `rule`: redirects when denied, otherwise returns the session. */
export function guard(rule: AccessRule) {
  return async ({ request }: LoaderFunctionArgs): Promise<Session> => {
    const session = await loadSession();
    const url = new URL(request.url);
    const decision = decideAccess(session, url.pathname, url.search, rule);
    if (decision.type === "redirect") throw redirect(decision.to);
    if (decision.type === "notFound") throw new Response("Not Found", { status: 404 });
    return session;
  };
}
