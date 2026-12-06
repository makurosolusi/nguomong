import { defineFeatureRoutes } from "../../routes/registry";

/** Signed-out pages (inside the public layout). Lazy so the auth form code stays out of the main bundle. */
export const authRoutes = defineFeatureRoutes("public", [
  { path: "login", lazy: async () => ({ Component: (await import("./login-page")).LoginPage }) },
  { path: "register", lazy: async () => ({ Component: (await import("./register-page")).RegisterPage }) },
  { path: "forgot-password", lazy: async () => ({ Component: (await import("./forgot-password-page")).ForgotPasswordPage }) },
  { path: "reset-password", lazy: async () => ({ Component: (await import("./reset-password-page")).ResetPasswordPage }) },
]);
