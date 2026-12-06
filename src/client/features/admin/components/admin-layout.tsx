import { useRouteLoaderData, Outlet } from "react-router";
import type { Role } from "../../../../shared/roles";
import type { Session } from "../../../../shared/session.schema";
import { Toaster } from "../../../components/toaster";
import { TooltipProvider } from "../../../components/ui";
import { SHELL_ROUTE_ID } from "../../../routes/shell-route";
import "../admin.strings";

/** The signed-in admin as the policy needs it. Only rendered under the shell route, whose loader guarantees a user. */
export function useActor(): { id: string; role: Role } {
  const session = useRouteLoaderData(SHELL_ROUTE_ID) as Session | undefined;
  if (!session?.user) throw new Error("Admin pages need a signed-in user; the shell route loader should have redirected");
  return { id: session.user.id, role: session.user.role };
}

/** Shared frame of every /admin page: toast outlet, tooltip provider and the routed page. */
export function AdminLayout() {
  return (
    <TooltipProvider delayDuration={150}>
      <Outlet />
      <Toaster />
    </TooltipProvider>
  );
}
