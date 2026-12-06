import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { runCli, type Io } from "../cli";
import { setSettingsStoreProvider } from "../cli/commands/builtin";
import "../cli/commands";
import { ConfigRuntime, loadConfig } from "../config";
import { createLogger } from "../logger";
import { cliSettingsStore } from "./cli-settings";
import { composeServices } from "./services";

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ngm-boot-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  setSettingsStoreProvider(undefined);
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const logger = createLogger({ level: "silent", format: "json" });
const ctx = (dir: string) => ({ compiled: false, cwd: dir, execDir: dir, isTTY: false });

test("composeServices creates a 0600 migrated DB, persists the secret and applies DB settings", async () => {
  const dir = tmp();
  const dataDir = join(dir, "data");
  const runtime = new ConfigRuntime({ flags: { "data-dir": dataDir }, env: { NODE_ENV: "development" }, ctx: ctx(dir) });
  const svc = await composeServices(runtime.config, { runtime, logger });
  try {
    expect(svc.dbPath).toBe(join(dataDir, "app.db"));
    expect(statSync(svc.dbPath).mode & 0o777).toBe(0o600);
    expect(svc.db.$client.query("select count(*) as n from instance_state").get()).toEqual({ n: 1 });
    expect(statSync(join(dataDir, "secret.key")).mode & 0o777).toBe(0o600);
    svc.db.$client.exec("insert into settings (key, value, updated_at) values ('APP_NAME', 'from-db', 0)");
    await runtime.reload();
    expect(runtime.config.appName).toBe("from-db");
  } finally {
    svc.close();
  }
  const secret = readFileSync(join(dataDir, "secret.key"), "utf8");
  const again = await composeServices(runtime.config, { runtime, logger });
  again.close();
  expect(readFileSync(join(dataDir, "secret.key"), "utf8")).toBe(secret); // never regenerated
});

test("close flushes buffered usage before the DB closes", async () => {
  const dir = tmp();
  const { config } = loadConfig(["-d", dir], {}, ctx(dir));
  const svc = await composeServices(config, { logger });
  svc.usage.record({ subject: "config:0", userId: null, chars: 5, audioMs: 100, error: false });
  svc.close();
  const raw = new Database(svc.dbPath, { readonly: true });
  expect(raw.query("select requests, chars from api_usage_daily").get()).toEqual({ requests: 1, chars: 5 });
  raw.close();
});

test("a signed-up user gets role user and an API key verifies through the lookup adapter", async () => {
  const dir = tmp();
  const { config } = loadConfig(["-d", dir, "--base-url", "http://localhost:3000"], {}, ctx(dir));
  const svc = await composeServices(config, { logger });
  try {
    const signUp = await svc.holder.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "a@example.com", password: "password-123", name: "A" }),
      }),
      "127.0.0.1",
    );
    expect(signUp.status).toBe(200);
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const session = await svc.auth.sessionFromRequest(new Request("http://localhost:3000/v1/x", { headers: { cookie } }));
    expect(session?.role).toBe("user");
    const created = await svc.holder.current.api.createApiKey({ body: { name: "k" }, headers: new Headers({ cookie }) });
    const found = await svc.auth.verifyApiKey(created.key);
    expect(found).toMatchObject({ userId: session?.userId, banned: false });
    expect(await svc.auth.verifyApiKey("ngm_nope")).toBeNull();
  } finally {
    svc.close();
  }
});

async function cli(argv: string[], dir: string) {
  const out: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: () => undefined, isTTY: false };
  const code = await runCli([...argv, "-d", dir], {}, io, ctx(dir));
  return { code, out: out.join("\n") };
}

test("config set / unset write the DB with updated_by null and an audit row", async () => {
  const dir = tmp();
  setSettingsStoreProvider(cliSettingsStore);
  expect((await cli(["config", "set", "APP_NAME", "x"], dir)).code).toBe(0);
  expect((await cli(["config", "set", "GOOGLE_CLIENT_SECRET", "s3cret-value"], dir)).code).toBe(0);
  expect((await cli(["config", "get", "APP_NAME"], dir)).out).toBe("x");
  const raw = new Database(join(dir, "app.db"), { readonly: true });
  expect(raw.query("select value, updated_by from settings where key = 'APP_NAME'").get()).toEqual({ value: "x", updated_by: null });
  expect((await cli(["config", "unset", "APP_NAME"], dir)).code).toBe(0);
  const rows = raw.query("select action, target_id, data_json from audit_log order by id").all() as { action: string; target_id: string; data_json: string | null }[];
  raw.close();
  expect(rows.map((r) => `${r.action}:${r.target_id}`)).toEqual(["settings.update:APP_NAME", "settings.update:GOOGLE_CLIENT_SECRET", "settings.unset:APP_NAME"]);
  expect(rows[0]?.data_json).toBe('{"value":"x"}');
  expect(rows[1]?.data_json).not.toContain("s3cret-value");
});

test("--docs prints the documentation and exits 0", async () => {
  const dir = tmp();
  const r = await cli(["--docs"], dir);
  expect(r.code).toBe(0);
  expect(r.out.length).toBeGreaterThan(500);
  expect(r.out).toContain("#");
});
