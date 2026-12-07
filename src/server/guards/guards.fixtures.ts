// Test-only: an app with the session/me/admin routes over an in-memory DB and cookie-keyed fake sessions.
import { eq } from "drizzle-orm";
import { approvalOrApproved } from "../../shared/approval";
import { createApp } from "../app";
import { migrate, openDb, schema, type AppDb } from "../db";
import { createLogger } from "../logger";
import { adminRoutes } from "../routes/admin.route";
import { meRoutes } from "../routes/me.route";
import { sessionRoutes } from "../routes/session.route";
import { ServiceState } from "../tts/service/state";
import { roleOrUser } from "./policy";
import type { SessionInfo, SessionSource } from "./session.guard";

export const SEED = [
  { id: "sa", role: "super_admin" }, { id: "sa2", role: "super_admin" },
  { id: "adm", role: "admin" }, { id: "adm2", role: "admin" },
  { id: "usr", role: "user" }, { id: "usr2", role: "user" },
] as const;

/** Cookie value that signs in as user `id`, or `imp:<admin>:<id>` for an impersonated session. */
export class FakeSessions implements SessionSource {
  stopped = 0;
  constructor(private readonly db: AppDb) {}

  async current(req: Request): Promise<SessionInfo | null> {
    const cookie = req.headers.get("cookie") ?? "";
    const [, by, as] = /^imp:(\w+):(\w+)$/.exec(cookie) ?? [];
    const id = as ?? cookie;
    const u = id ? this.db.select().from(schema.user).where(eq(schema.user.id, id)).get() : undefined;
    if (!u) return null;
    return {
      userId: u.id, name: u.name, email: u.email, image: u.image, role: roleOrUser(u.role),
      locale: u.locale, theme: u.theme, banned: u.banned === true, approvalStatus: approvalOrApproved(u.approvalStatus), impersonatedBy: by ?? null,
    };
  }
  async stopImpersonating(): Promise<Response> {
    this.stopped++;
    return new Response(null, { headers: { "Set-Cookie": "better-auth.session_token=restored; Path=/" } });
  }
}

export function makeApp(seed: ReadonlyArray<{ id: string; role: string }> = SEED, opts: { notify?: boolean | ((id: string) => Promise<void>) } = {}) {
  const db = openDb(":memory:");
  migrate(db);
  for (const s of seed) db.insert(schema.user).values({ id: s.id, name: `Name ${s.id}`, email: `${s.id}@example.test`, role: s.role }).run();
  const sessions = new FakeSessions(db);
  const logger = createLogger({ level: "error", format: "json", write: () => {} });
  const config = {
    ttsApiKeys: [], nodeEnv: "production" as const, trustProxy: false, defaultTtsLang: "id", ttsDefaultSteps: 8, ttsVoiceAliases: {}, baseUrl: undefined,
  };
  const notified: string[] = [];
  const custom = typeof opts.notify === "function" ? opts.notify : undefined;
  const deps = { db, sessions };
  const app = createApp({
    config, state: new ServiceState(), logger, socketIp: () => "127.0.0.1",
    plugins: [sessionRoutes(deps), meRoutes(deps), adminRoutes({ ...deps, notifyApproved: custom ? (u) => custom(u.id) : opts.notify ? async (u) => void notified.push(u.id) : undefined })],
  });
  /** `as` = cookie (user id); `body` is sent as JSON. */
  const call = (path: string, o: { as?: string; method?: string; body?: unknown } = {}) =>
    app.handle(new Request(`http://localhost${path}`, {
      method: o.method ?? "GET",
      headers: { ...(o.as ? { Cookie: o.as } : {}), ...(o.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }));
  const audits = () => db.$client.query("SELECT action, actor_user_id, target_id, data_json FROM audit_log ORDER BY id").all() as
    { action: string; actor_user_id: string | null; target_id: string | null; data_json: string | null }[];
  return { db, call, audits, sessions, notified };
}
