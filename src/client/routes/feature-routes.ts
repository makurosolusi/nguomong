import { devRoutes } from "../features/dev/routes";
import type { FeatureRouteGroup } from "./registry";

/**
 * Every feature's route group. A feature task adds one import and one entry here,
 * e.g. `import { adminRoutes } from "../features/admin/routes"`.
 * The playground has its group in routes.tsx because it exists today.
 */
export const FEATURE_ROUTE_GROUPS: readonly FeatureRouteGroup[] = [devRoutes];
