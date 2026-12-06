import { defineFeatureRoutes } from "../../routes/registry";

/** The signed-in user's home: `/app` (dashboard) and `/app/keys` (API keys + usage). Pages load lazily. */
export const appRoutes = defineFeatureRoutes("shell", [
  { path: "app", lazy: async () => ({ Component: (await import("./dashboard-page")).DashboardPage }) },
  { path: "app/keys", lazy: async () => ({ Component: (await import("./keys-page")).KeysPage }) },
]);
