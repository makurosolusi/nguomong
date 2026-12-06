import { defineConfig } from "drizzle-kit";

// Dev-time only (`bunx drizzle-kit generate`): the binary applies the bundled SQL via our own migrator, never drizzle-kit.
// Schema files live under src/server/db/schema/ (created by the DB task); migrations are written to ./drizzle.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/server/db/schema/*.schema.ts",
  out: "./drizzle",
});
