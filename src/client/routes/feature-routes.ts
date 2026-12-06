import { adminRoutes } from "../features/admin/routes";
import { appRoutes } from "../features/app/routes";
import { authRoutes } from "../features/auth/routes";
import { devRoutes } from "../features/dev/routes";
import { profileRoutes } from "../features/profile/routes";
import { setupRoutes } from "../features/setup/routes";
import type { FeatureRouteGroup } from "./registry";

/**
 * Every feature's route group. A feature task adds one import and one entry here.
 * The playground has its group in routes.tsx because it existed first.
 */
export const FEATURE_ROUTE_GROUPS: readonly FeatureRouteGroup[] = [
  setupRoutes,
  authRoutes,
  appRoutes,
  profileRoutes,
  adminRoutes,
  devRoutes,
];
