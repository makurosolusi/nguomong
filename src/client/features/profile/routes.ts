import { defineFeatureRoutes } from "../../routes/registry";

/** `/profile` inside the signed-in shell (any role). */
export const profileRoutes = defineFeatureRoutes("shell", [
  { path: "profile", lazy: async () => ({ Component: (await import("./profile-page")).ProfilePage }) },
]);
