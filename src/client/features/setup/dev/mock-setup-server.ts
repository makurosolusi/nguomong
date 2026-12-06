/**
 * Runs the real SPA against the setup mock, for browser QA:
 *   bun src/client/features/setup/dev/mock-setup-server.ts
 * Env: MOCK_PORT=3110, MOCK_MODE=token|owner_email|first_login, MOCK_ENV_GOOGLE=1, MOCK_CLAIMED_SESSION=1, MOCK_SLOW=1 (3 MB/s download).
 * The magic link is /setup?token=K7QM-2VXD-9HTR-4WNB-6PLC-8ZFJ-3GYA-5SEU. Not imported by production code.
 */
import { Elysia } from "elysia";
import { WEB_ROUTES } from "../../../../server/web";
import { ClaimModeSchema } from "../../../../shared/setup.schema";
import { createSetupMock } from "./mock-setup";

const mock = createSetupMock({
  mode: ClaimModeSchema.catch("token").parse(process.env.MOCK_MODE),
  googleFromEnv: process.env.MOCK_ENV_GOOGLE === "1",
  claimSession: process.env.MOCK_CLAIMED_SESSION === "1" ? true : undefined,
  downloadBps: process.env.MOCK_SLOW === "1" ? 3 * 1_048_576 : undefined,
});

const port = Number(process.env.MOCK_PORT ?? 3110);
const app = new Elysia({ serve: { routes: WEB_ROUTES } })
  .all("/api/*", async ({ request }) => (await mock.handle(request)) ?? new Response("not found", { status: 404 }))
  .listen(port);
console.log(`setup mock on http://localhost:${app.server?.port ?? port}/setup`);
