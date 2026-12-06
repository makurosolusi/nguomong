import { useMemo } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
import type { Session } from "../../shared/session.schema";
import type { SessionProvider } from "../components/shell/session";
import { AppShell } from "../layouts/app-shell";
import { LOGIN_PATH } from "./access";
import { postAndRefresh } from "./session";

export const SHELL_ROUTE_ID = "shell";
/** The impersonator is always a developer who started from the user list. */
const AFTER_STOP_IMPERSONATING_PATH = "/dev/users";

/** Mounts AppShell with a SessionProvider built from the shell route's guarded loader data. */
export function ShellRoute() {
  const session = useRouteLoaderData(SHELL_ROUTE_ID) as Session | undefined;
  const navigate = useNavigate();
  const provider = useMemo<SessionProvider | null>(() => {
    if (!session?.user) return null;
    return {
      user: session.user,
      impersonatedBy: session.impersonatedBy,
      signOut: async () => {
        await postAndRefresh("/api/auth/sign-out");
        await navigate(LOGIN_PATH);
      },
      stopImpersonating: async () => {
        await postAndRefresh("/api/session/stop-impersonating");
        await navigate(AFTER_STOP_IMPERSONATING_PATH, { replace: true });
      },
    };
  }, [session, navigate]);
  return provider ? <AppShell session={provider} /> : null;
}
