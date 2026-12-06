import type { RouteObject } from "react-router";
import { PublicLayout } from "../layouts/public-layout";
import { ForbiddenPage, NotFoundPage, RouteErrorBoundary, ServerErrorPage } from "./error-pages";
import { guard } from "./loaders";
import { routesForArea, type FeatureRoute, type FeatureRouteGroup } from "./registry";
import { ShellRoute, SHELL_ROUTE_ID } from "./shell-route";

/** Strips `minRole` and attaches the loader that enforces it (shell) or the area rule. */
function withGuard(route: FeatureRoute, rule: Parameters<typeof guard>[0]): RouteObject {
  const { minRole, ...rest } = route;
  void minRole; // consumed by the caller via `rule`
  return { ...rest, loader: guard(rule) } as RouteObject;
}

/** Builds the full route tree from the built-in pages plus every registered feature group. */
export function buildRoutes(groups: readonly FeatureRouteGroup[]): RouteObject[] {
  return [
    {
      path: "/",
      loader: guard({ kind: "any" }),
      errorElement: <RouteErrorBoundary />,
      children: [
        // The parent loader only runs on first entry (its own pathname never changes), so "/" needs its own to redirect on client-side navigations.
        { index: true, loader: guard({ kind: "any" }), element: null },
        {
          Component: PublicLayout,
          loader: guard({ kind: "public" }),
          children: routesForArea(groups, "public").map((r) => withGuard(r, { kind: "public" })),
        },
        ...routesForArea(groups, "setup").map((r) => withGuard(r, { kind: "setup" })),
        {
          id: SHELL_ROUTE_ID,
          Component: ShellRoute,
          loader: guard({ kind: "auth", min: "user" }),
          children: routesForArea(groups, "shell").map((r) => withGuard(r, { kind: "auth", min: r.minRole ?? "user" })),
        },
        { path: "403", Component: ForbiddenPage },
        { path: "500", Component: ServerErrorPage },
        { path: "*", Component: NotFoundPage },
      ],
    },
  ];
}
