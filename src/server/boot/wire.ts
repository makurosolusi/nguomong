import type { AppPlugin, RequestGate } from "../app";
import { authPlugin } from "../auth/auth.holder";
import type { ConfigRuntime } from "../config";
import { assertNotLastSuperAdmin, betterAuthSessions, requireRole } from "../guards";
import type { LogRing } from "../logger/ring";
import type { Logger } from "../logger";
import { adminRoutes } from "../routes/admin.route";
import { devAuthFromHolder, devRoutes } from "../routes/dev.route";
import { docsRoute } from "../routes/docs.route";
import { meRoutes } from "../routes/me.route";
import { sessionRoutes } from "../routes/session.route";
import { DbSettingsStore } from "../settings";
import { setupRoutes } from "../setup/setup.route";
import { createTokenLimiter } from "../setup/setup-token";
import type { Services } from "./services";
import { csrfGuard } from "./csrf";
import { instanceGate } from "./gate";

export interface Wiring {
  plugins: AppPlugin[];
  gate: RequestGate;
}

/**
 * Everything the full (claimable) server mounts: auth, setup, session, me, admin, dev and docs routes, plus the request gate
 * (CSRF guard first, then the instance-claim gate). Needs the real claim port and a config runtime.
 */
export function wireServer(s: Services & { claim: NonNullable<Services["claim"]>; runtime: ConfigRuntime }, o: { logs: LogRing; logger: Logger; onClaimed?: () => void }): Wiring {
  const { db, holder, runtime } = s;
  const sessions = betterAuthSessions(holder);
  const csrf = csrfGuard(() => runtime.config);
  const claimGate = instanceGate(db, o.onClaimed);
  const dev: AppPlugin = (app, ctx) =>
    devRoutes({
      db, runtime, store: new DbSettingsStore(db), auth: devAuthFromHolder(holder), logs: o.logs,
      requireSuperAdmin: (req) => requireRole("super_admin", req, ctx, sessions),
      policy: { assertNotLastSuperAdmin: (id, next) => (next === "super_admin" ? undefined : assertNotLastSuperAdmin(db, id)) },
    })(app, ctx);
  return {
    plugins: [
      authPlugin(holder),
      setupRoutes({ db, runtime, claim: s.claim, holder, tokenLimiter: createTokenLimiter(), logger: o.logger }),
      sessionRoutes({ db, sessions }),
      meRoutes({ db, sessions }),
      adminRoutes({ db, sessions }),
      dev,
      docsRoute,
    ],
    gate: async (req, ctx) => (await csrf(req, ctx)) ?? claimGate(req, ctx),
  };
}
