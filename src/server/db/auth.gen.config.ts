// Schema generator input only (never imported at runtime). Regenerate with:
//   bunx @better-auth/cli@latest generate --config src/server/db/auth.gen.config.ts --output src/server/db/schema/auth.schema.ts -y
// then `bun run db:generate`. The CLI (1.4.x, latest on npm) reads our better-auth 1.7.29 plugins from node_modules; verified 2026-12-06.
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { authPlugins, USER_ADDITIONAL_FIELDS } from "../auth/auth.plugins";

export const auth = betterAuth({
  database: drizzleAdapter({} as never, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
  user: { additionalFields: USER_ADDITIONAL_FIELDS },
  plugins: authPlugins({ rateLimitWindowMs: 60_000, rateLimitMax: 60 }),
});
