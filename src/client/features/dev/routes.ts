import { defineFeatureRoutes } from "../../routes/registry";
import "./dev.strings";

/** Developer (super_admin) pages. Lazy so the playground and sign-in bundles do not carry them. */
export const devRoutes = defineFeatureRoutes("shell", [
  { path: "dev", minRole: "super_admin", lazy: async () => ({ Component: (await import("./pages/info-page")).DevInfoPage }) },
  { path: "dev/users", minRole: "super_admin", lazy: async () => ({ Component: (await import("./pages/users-page")).DevUsersPage }) },
  { path: "dev/settings", minRole: "super_admin", lazy: async () => ({ Component: (await import("./pages/settings-page")).DevSettingsPage }) },
  { path: "dev/audit-log", minRole: "super_admin", lazy: async () => ({ Component: (await import("./pages/audit-page")).DevAuditPage }) },
  { path: "dev/logs", minRole: "super_admin", lazy: async () => ({ Component: (await import("./pages/logs-page")).DevLogsPage }) },
  { path: "dev/ui", minRole: "super_admin", lazy: async () => ({ Component: (await import("../../components/ui/gallery")).UiGallery }) },
]);
