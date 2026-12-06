import type { RouteObject } from "react-router";
import type { Role } from "../../shared/roles";

/** Where a feature's routes live: signed-out pages in the public layout, the setup wizard, or inside the signed-in app shell. */
export type RouteArea = "public" | "setup" | "shell";

/** A feature route: a react-router route plus the minimum role for shell routes (default `user`). */
export type FeatureRoute = Pick<RouteObject, "path" | "index" | "lazy" | "Component" | "element" | "children" | "handle"> & { minRole?: Role };

export interface FeatureRouteGroup {
  area: RouteArea;
  routes: readonly FeatureRoute[];
}

/** Declares a feature's routes; list the result in `routes/feature-routes.ts`. */
export function defineFeatureRoutes(area: RouteArea, routes: readonly FeatureRoute[]): FeatureRouteGroup {
  return { area, routes };
}

/** All routes of one area, across feature groups, in registration order. Duplicate paths are a programming error. */
export function routesForArea(groups: readonly FeatureRouteGroup[], area: RouteArea): FeatureRoute[] {
  const routes = groups.filter((g) => g.area === area).flatMap((g) => g.routes);
  const seen = new Set<string>();
  for (const r of routes) {
    if (r.path === undefined) continue;
    if (seen.has(r.path)) throw new Error(`Route path "${r.path}" is registered twice in area "${area}"`);
    seen.add(r.path);
  }
  return [...routes];
}
