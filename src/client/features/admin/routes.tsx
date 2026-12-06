import { defineFeatureRoutes } from "../../routes/registry";
import { AdminLayout } from "./components/admin-layout";

/** `/admin`, `/admin/users`, `/admin/usage`: admin role or above; pages load lazily so the bundle stays small for plain users. */
export const adminRoutes = defineFeatureRoutes("shell", [
  {
    path: "admin",
    minRole: "admin",
    Component: AdminLayout,
    children: [
      { index: true, lazy: async () => ({ Component: (await import("./pages/overview-page")).OverviewPage }) },
      { path: "users", lazy: async () => ({ Component: (await import("./pages/users-page")).UsersPage }) },
      { path: "usage", lazy: async () => ({ Component: (await import("./pages/usage-page")).UsagePage }) },
    ],
  },
]);
