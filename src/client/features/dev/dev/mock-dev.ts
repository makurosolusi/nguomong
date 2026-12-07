/**
 * Dev-only mock of the super_admin session and /api/dev/* so the Developer pages can be built and QA'd without the real server.
 *   bun src/client/features/dev/dev/mock-dev.ts      (MOCK_PORT=3110)
 * Sign in is skipped: you are always the Developer "Dewi Anggraini"; "View as" switches the session cookie to that user.
 * Nothing here is imported by the app bundle.
 */
import { Elysia } from "elysia";
import { WEB_ROUTES } from "../../../../server/web";
import type { Role } from "../../../../shared/roles";
import type { DevSetting, DevUser, LogItem, LogLevel } from "../dev.types";

const ME = "usr_dewi";
const IMPERSONATE_COOKIE = "mock_impersonating";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });
const fail = (status: number, code: string, message: string) => json({ error: { message, type: "invalid_request_error", param: null, code } }, status);

const NAMES = ["Dewi Anggraini", "Budi Santoso", "Citra Lestari", "Eko Prasetyo", "Farah Nabila", "Gilang Ramadhan", "Hana Putri", "Indra Wijaya", "Joko Susilo", "Kirana Dewi", "Lukman Hakim", "Maya Sari"];
const users: DevUser[] = NAMES.map((name, i) => ({
  id: i === 0 ? ME : `usr_${String(i).padStart(3, "0")}`,
  name,
  email: `${name.split(" ")[0]?.toLowerCase()}@example.test`,
  role: (i === 0 ? "super_admin" : i < 3 ? "admin" : "user") as Role,
  banned: i === 7,
  createdAt: new Date(Date.now() - (i + 1) * 86_400_000 * 3).toISOString(),
}));

const src = (kind: DevSetting["source"]["kind"], detail: string = kind): DevSetting["source"] => ({ kind, detail });
const mk = (key: string, env: string, type: DevSetting["type"], value: string, description: string, over: Partial<DevSetting> = {}): DevSetting => ({
  key, env, type, value, description, secret: false, source: src("default"), lockedBy: null, restartRequired: false, editable: true, scope: "runtime", ...over,
});
const settings: DevSetting[] = [
  mk("nodeEnv", "NODE_ENV", "enum", "development", "Runtime mode. Also selects the .env.{mode} files.", { scope: "boot", editable: false, source: src("env", "NODE_ENV") }),
  mk("port", "PORT", "integer", "3000", "HTTP port.", { restartRequired: true, lockedBy: src("flag", "--port"), editable: false, source: src("flag", "--port") }),
  mk("host", "HOST", "string", "127.0.0.1", "Bind address.", { restartRequired: true }),
  mk("baseUrl", "BASE_URL", "string", "(unset)", "Public URL of this server, used in emails and callbacks."),
  mk("trustProxy", "TRUST_PROXY", "boolean", "false", "Trust X-Forwarded-* headers from a reverse proxy."),
  mk("idleTimeoutSec", "IDLE_TIMEOUT_SEC", "integer", "30", "Seconds a connection may stay idle.", { restartRequired: true }),
  mk("dataDir", "DATA_DIR", "string", "/var/lib/nguomong", "Where the database and model files live.", { scope: "boot", editable: false, source: src("envfile", ".env.production") }),
  mk("dbPath", "DB_PATH", "string", "/var/lib/nguomong/app.db", "SQLite database file.", { scope: "boot", editable: false }),
  mk("logLevel", "LOG_LEVEL", "enum", "info", "Minimum level written to the log."),
  mk("logFormat", "LOG_FORMAT", "enum", "pretty", "pretty for terminals, json for log shippers."),
  mk("ttsWorkers", "TTS_WORKERS", "integer", "2", "Engine worker count.", { restartRequired: true, source: src("db") }),
  mk("ttsQueueMax", "TTS_QUEUE_MAX", "integer", "32", "Requests that may wait before the server answers 429."),
  mk("ttsApiKeys", "TTS_API_KEYS", "list", "(empty)", "Static API keys accepted on /v1/*.", { secret: true, value: "****" }),
  mk("ttsVoiceAliases", "TTS_VOICE_ALIASES", "map", "alloy=F1,nova=F2", "Extra voice names mapped to built-in voices."),
  mk("assetsAutoDownload", "ASSETS_AUTO_DOWNLOAD", "boolean", "true", "Download model files on first start."),
  mk("smtpHost", "SMTP_HOST", "string", "(unset)", "Mail server host. Mail is only logged until this is set."),
  mk("smtpPort", "SMTP_PORT", "integer", "587", "Mail server port."),
  mk("smtpPass", "SMTP_PASS", "string", "(unset)", "Mail server password.", { secret: true }),
  mk("ownerEmail", "OWNER_EMAIL", "string", "(unset)", "Who may claim this instance.", { scope: "boot", editable: false }),
  mk("betterAuthSecret", "BETTER_AUTH_SECRET", "string", "****", "Signs sessions. Rotating it signs everyone out.", { secret: true, lockedBy: src("env", "BETTER_AUTH_SECRET"), editable: false, source: src("env", "BETTER_AUTH_SECRET") }),
  mk("disableSignup", "DISABLE_SIGNUP", "boolean", "false", "Only admins can create accounts when true."),
  mk("requireApproval", "REQUIRE_APPROVAL", "boolean", "true", "New sign-ups wait for an admin to approve them."),
  mk("rateLimitEnabled", "RATE_LIMIT_ENABLED", "boolean", "true", "Throttle sign-in and API calls."),
  mk("appName", "APP_NAME", "string", "Nguomong", "Name shown in the header and emails."),
  mk("defaultLocale", "DEFAULT_LOCALE", "string", "en", "Language for new visitors."),
];
const ENUMS: Record<string, string[]> = { logLevel: ["trace", "debug", "info", "warn", "error", "silent"], logFormat: ["pretty", "json"] };

const AUDIT_ACTIONS = ["user.role_change", "settings.update", "user.impersonate_start", "user.impersonate_stop", "settings.unset", "apikey.create", "user.ban"];
const audit = Array.from({ length: 140 }, (_, i) => ({
  id: 140 - i,
  createdAt: new Date(Date.now() - i * 1_800_000).toISOString(),
  actorUserId: i % 9 === 0 ? null : ME,
  actorName: i % 9 === 0 ? null : "Dewi",
  actorEmail: i % 9 === 0 ? null : "dewi@example.com",
  targetName: null as string | null,
  targetEmail: null as string | null,
  action: AUDIT_ACTIONS[i % AUDIT_ACTIONS.length] as string,
  targetType: i % 3 === 0 ? "setting" : "user",
  targetId: i % 3 === 0 ? "ttsWorkers" : `usr_${String(i % 12).padStart(3, "0")}`,
  ip: "203.0.113.7",
  userAgent: "Mozilla/5.0 (Macintosh)",
  data: i % 4 === 0 ? null : { from: "user", to: "admin", note: "mock entry", n: i },
}));

let nextLog = 1;
const logs: LogItem[] = [];
const LEVELS: LogLevel[] = ["info", "info", "info", "debug", "warn", "error", "trace"];
const MESSAGES = ["http request", "tts synthesized", "session refreshed", "queue depth high", "engine worker restarted", "audit written", "asset check"];
const pushLog = () => {
  const n = nextLog++;
  logs.push({ id: n, time: new Date().toISOString(), level: LEVELS[n % LEVELS.length] as LogLevel, msg: `${MESSAGES[n % MESSAGES.length]} #${n}`, fields: n % 3 === 0 ? {} : { requestId: `req_${n.toString(36)}`, ms: (n * 7) % 400, path: "/v1/audio/speech" } });
  if (logs.length > 2000) logs.shift();
};
for (let i = 0; i < 250; i++) pushLog();
setInterval(pushLog, 1500);

const startedAt = Date.now() - 3 * 3600_000 - 14 * 60_000;
const impersonating = (req: Request) => req.headers.get("cookie")?.match(new RegExp(`${IMPERSONATE_COOKIE}=([\\w-]+)`))?.[1];

function page<T extends { id: string | number }>(rows: T[], q: URLSearchParams, newestFirst: boolean) {
  const limit = Math.min(Number(q.get("limit") ?? 50), 100);
  const cursor = q.get("cursor");
  const after = cursor === null ? rows : rows.filter((r) => (newestFirst ? Number(r.id) < Number(cursor) : String(r.id) > cursor));
  const items = after.slice(0, limit);
  return json({ items, nextCursor: after.length > limit ? (items.at(-1)?.id ?? null) : null });
}

export function createMockDev() {
  return new Elysia({ serve: { routes: WEB_ROUTES } })
    .get("/api/session", ({ request }) => {
      const as = impersonating(request);
      const user = as ? users.find((u) => u.id === as) : users[0];
      return json({ instance: "claimed", user: user && { id: user.id, name: user.name, email: user.email, role: user.role }, impersonatedBy: as ? ME : null });
    })
    .post("/api/session/stop-impersonating", () => json({ ok: true }, 200, { "set-cookie": `${IMPERSONATE_COOKIE}=; Path=/; Max-Age=0` }))
    .post("/api/auth/sign-out", () => json({ ok: true }))
    .get("/api/docs", () => new Response("<h1>API docs (mock)</h1>", { headers: { "content-type": "text/html" } }))
    .get("/api/ready", () => {
      const t = (Date.now() / 1000) % 40;
      const downloading = t < 12;
      return json({
        ready: !downloading,
        assets: downloading
          ? { ready: false, state: "downloading", bytesDone: Math.round((t / 12) * 401e6), bytesTotal: 401e6, bytesPerSec: 18e6, etaSec: Math.round(12 - t) }
          : { ready: true, state: "ready", bytesDone: 401e6, bytesTotal: 401e6, bytesPerSec: 0, etaSec: null },
        engine: { state: downloading ? "idle" : "ready", workers: 2, warm: downloading ? 0 : 2, queued: 0, active: downloading ? 0 : 1 },
      }, downloading ? 503 : 200);
    })
    .get("/api/dev/info", () =>
      json({
        version: "0.9.0", commit: "e65af1b9c2d4", buildDate: "2026-12-05T09:30:00Z", bun: "1.4.2", platform: "darwin", arch: "arm64",
        uptimeSec: Math.round((Date.now() - startedAt) / 1000), mode: "development", dataDir: "/var/lib/nguomong", db: { path: "/var/lib/nguomong/app.db", sizeBytes: 2_457_600 },
        assets: { ready: true, state: "ready", bytesDone: 401e6, bytesTotal: 401e6, bytesPerSec: 0, etaSec: null },
        engine: { state: "ready", workers: 2, warm: 2, queued: 0, active: 1 },
        configSources: { default: 16, db: 1, env: 2, envfile: 1, flag: 1, autoenv: 1 },
        smtp: { configured: false, noticeKey: "dev.smtpNotConfigured" },
        instance: { state: "claimed", ownerUserId: ME, ownerName: "Dewi", ownerEmail: "dewi@example.com", claimMethod: "token", claimedAt: new Date(Date.now() - 600_000).toISOString() },
      }),
    )
    .get("/api/dev/users", ({ request }) => page([...users].sort((a, b) => a.id.localeCompare(b.id)), new URL(request.url).searchParams, false))
    .post("/api/dev/users/:id/role", async ({ request, params }) => {
      const { role } = (await request.json()) as { role: Role };
      const target = users.find((u) => u.id === params.id);
      if (!target) return fail(404, "user_not_found", "No such user.");
      if (target.role === "super_admin" && role !== "super_admin" && users.filter((u) => u.role === "super_admin").length === 1) {
        return fail(409, "last_super_admin", "This is the last Developer account; promote someone else first.");
      }
      target.role = role;
      return json({ id: target.id, role });
    })
    .post("/api/dev/users/:id/impersonate", ({ params }) => {
      const target = users.find((u) => u.id === params.id);
      if (!target) return fail(404, "user_not_found", "No such user.");
      if (target.role === "super_admin") return fail(403, "cannot_impersonate_super_admin", "A developer account cannot be impersonated.");
      return json({ ok: true }, 200, { "set-cookie": `${IMPERSONATE_COOKIE}=${target.id}; Path=/` });
    })
    .get("/api/dev/settings", () => json({ items: settings }))
    .put("/api/dev/settings/:key", async ({ request, params }) => {
      const s = settings.find((x) => x.key === params.key);
      const { value } = (await request.json()) as { value: string };
      if (!s) return fail(404, "setting_unknown", `unknown setting "${params.key}"`);
      if (s.lockedBy) return fail(409, "setting_locked", `${s.env}: Set via environment (${s.lockedBy.detail}); remove it there to edit it here`);
      if (s.type === "integer" && !/^\d+$/.test(value)) return fail(400, "setting_invalid", `${s.env}="${value}": expected integer 1-65535`);
      if (ENUMS[s.key] && !ENUMS[s.key]?.includes(value)) return fail(400, "setting_invalid", `${s.env}="${value}": expected ${ENUMS[s.key]?.join(", ")}`);
      s.value = s.secret ? "****" : value;
      s.source = src("db");
      return json({ restartRequired: s.restartRequired });
    })
    .delete("/api/dev/settings/:key", ({ params }) => {
      const s = settings.find((x) => x.key === params.key);
      if (!s) return fail(404, "setting_unknown", `unknown setting "${params.key}"`);
      s.source = src("default");
      return json({ restartRequired: s.restartRequired });
    })
    .get("/api/dev/audit-log", ({ request }) => {
      const q = new URL(request.url).searchParams;
      const rows = audit.filter((r) => (!q.get("action") || r.action === q.get("action")) && (!q.get("actor") || r.actorUserId === q.get("actor")));
      return page(rows, q, true);
    })
    .get("/api/dev/logs", ({ request }) => {
      const q = new URL(request.url).searchParams;
      const needle = q.get("q")?.toLowerCase();
      const rows = [...logs].reverse().filter((r) => (!q.get("level") || r.level === q.get("level")) && (!needle || `${r.msg} ${JSON.stringify(r.fields)}`.toLowerCase().includes(needle)));
      return page(rows, q, true);
    });
}

if (import.meta.main) {
  const port = Number(process.env.MOCK_PORT ?? 3110);
  const app = createMockDev().listen(port);
  console.log(`mock dev pages on http://localhost:${app.server?.port ?? port}/dev`);
}
