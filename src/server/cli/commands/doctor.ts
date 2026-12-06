import { accessSync, constants, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { detectContext, type AppConfig } from "../../config";
import { integrityCheck, isDbInUse } from "../../db/backup";
import { migrationStatus } from "../../db/migrator";
import { loadOrt } from "../../tts/runtime";
import { createAssetManager } from "../../tts/service/bootstrap";
import { bold, green, red, yellow, dim } from "../color";
import { addCommand } from "../registry";

const EXIT_UNAVAILABLE = 69;
const BASE_URL_TIMEOUT_MS = 3000;
const GROUP_OTHER_BITS = 0o077;

type Status = "ok" | "warn" | "fail";
export interface Check {
  id: string;
  status: Status;
  detail: string;
  hint?: string;
  /** Set when the failure is "unavailable" (busy port): doctor then exits 69. */
  unavailable?: boolean;
}
type Probe = (config: AppConfig) => Check | Promise<Check>;

const ok = (id: string, detail: string): Check => ({ id, status: "ok", detail });
const warn = (id: string, detail: string, hint: string): Check => ({ id, status: "warn", detail, hint });
const fail = (id: string, detail: string, hint: string): Check => ({ id, status: "fail", detail, hint });
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

function dataDirCheck(c: AppConfig): Check {
  const id = "data-dir";
  if (!existsSync(c.dataDir)) {
    try {
      accessSync(dirname(c.dataDir), constants.W_OK);
      return warn(id, `${c.dataDir} does not exist yet`, "it is created on first start");
    } catch {
      return fail(id, `${c.dataDir} does not exist and its parent is not writable`, "create it or pick another DATA_DIR");
    }
  }
  try {
    const probe = mkdtempSync(join(c.dataDir, ".doctor-"));
    rmSync(probe, { recursive: true });
  } catch (e) {
    return fail(id, `${c.dataDir} is not writable: ${why(e)}`, "fix the owner or mode, or set DATA_DIR elsewhere");
  }
  if (process.platform !== "win32" && (statSync(c.dataDir).mode & GROUP_OTHER_BITS) !== 0) {
    return warn(id, `${c.dataDir} is accessible to other users`, `chmod 700 ${c.dataDir} (it holds the database and secrets)`);
  }
  return ok(id, `${c.dataDir} is writable and private`);
}

function dbCheck(c: AppConfig): Check {
  const id = "database";
  if (!existsSync(c.dbPath)) return warn(id, `${c.dbPath} does not exist yet`, "it is created and migrated on first start");
  try {
    if (isDbInUse(c.dbPath)) return ok(id, `${c.dbPath} is in use by a running server (integrity check skipped)`);
    const verdict = integrityCheck(c.dbPath);
    if (verdict !== "ok") return fail(id, `integrity_check: ${verdict}`, "restore a backup with 'db restore <file>'");
    const m = migrationStatus(c.dbPath);
    return m.pending.length
      ? warn(id, `${m.applied}/${m.total} migrations applied; pending: ${m.pending.join(", ")}`, "run 'migrate up' (the server also migrates at start)")
      : ok(id, `integrity ok, ${m.applied}/${m.total} migrations applied`);
  } catch (e) {
    return fail(id, `cannot read ${c.dbPath}: ${why(e)}`, "is it a SQLite file? try 'db restore <file>'");
  }
}

function portCheck(c: AppConfig): Check {
  const id = "port";
  try {
    Bun.listen({ hostname: c.host, port: c.port, socket: { data() {} } }).stop(true);
    return ok(id, `${c.host}:${c.port} is free`);
  } catch (e) {
    const busy = (e as { code?: string }).code === "EADDRINUSE";
    return { ...fail(id, busy ? `${c.host}:${c.port} is already in use` : `cannot listen on ${c.host}:${c.port}: ${why(e)}`, busy ? "is the server already running? pick another PORT" : "pick another HOST or PORT"), ...(busy ? { unavailable: true } : {}) };
  }
}

const configCheck: Probe = (c) =>
  c.nodeEnv === "production" && !c.baseUrl
    ? warn("config", "valid, but BASE_URL is unset in production", "set BASE_URL so sign-in redirects and claim links are correct")
    : ok("config", "all settings valid");

async function assetsCheck(c: AppConfig): Promise<Check> {
  const id = "assets";
  if (!existsSync(c.assetsDir)) return warn(id, `${c.assetsDir} does not exist yet`, "run 'assets pull' or 'assets import <dir>'");
  const files = (await createAssetManager(c).check()).files;
  const bad = files.filter((f) => f.state !== "ready");
  if (!bad.length) return ok(id, `${files.length}/${files.length} files present, sizes and hashes match`);
  const corrupt = bad.filter((f) => f.state === "corrupt");
  if (corrupt.length) return fail(id, `corrupt: ${corrupt.map((f) => f.path).join(", ")}`, "run 'assets pull' to re-download");
  return warn(id, `${bad.length}/${files.length} files missing`, "run 'assets pull' (the server also downloads them at start)");
}

async function runtimeCheck(c: AppConfig): Promise<Check> {
  try {
    await loadOrt(detectContext().compiled ? { runtimeDir: join(c.assetsDir, "runtime") } : {});
    return ok("runtime", "ONNX Runtime loads");
  } catch (e) {
    return fail("runtime", `ONNX Runtime did not load: ${why(e)}`, "run 'assets pull' (compiled builds keep the runtime lib in ASSETS_DIR/runtime)");
  }
}

const oauthCheck: Probe = (c) => {
  const id = "oauth";
  if (!c.googleClientId && !c.googleClientSecret) return warn(id, "Google sign-in is not configured", "set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or finish it in the setup wizard");
  if (!c.googleClientId || !c.googleClientSecret) return fail(id, `${c.googleClientId ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"} is missing`, "set both or neither");
  if (!c.baseUrl) return warn(id, "Google credentials set, but BASE_URL is unset", "set BASE_URL; the redirect URI is <BASE_URL>/api/auth/callback/google");
  return ok(id, `Google credentials set; redirect URI ${c.baseUrl.replace(/\/+$/, "")}/api/auth/callback/google`);
};

const smtpCheck: Probe = (c) => {
  const id = "smtp";
  if (!c.smtpHost) return warn(id, "SMTP is not configured; no email is sent", "set SMTP_HOST (and SMTP_FROM) to enable invites and password resets");
  const missing = [c.smtpFrom ? "" : "SMTP_FROM", c.smtpUser && !c.smtpPass ? "SMTP_PASS" : ""].filter(Boolean);
  return missing.length ? warn(id, `${c.smtpHost} set, but ${missing.join(", ")} is missing`, "complete the SMTP settings") : ok(id, `${c.smtpHost}:${c.smtpPort ?? "default port"}`);
};

async function baseUrlCheck(c: AppConfig): Promise<Check> {
  const id = "base-url";
  if (!c.baseUrl) return ok(id, "BASE_URL is unset (skipped)");
  try {
    const res = await fetch(c.baseUrl, { method: "HEAD", signal: AbortSignal.timeout(BASE_URL_TIMEOUT_MS) });
    return ok(id, `${c.baseUrl} answered HTTP ${res.status}`);
  } catch (e) {
    return warn(id, `${c.baseUrl} is not reachable: ${why(e)}`, "expected before the first start; otherwise check DNS, the proxy and BASE_URL");
  }
}

const PROBES: [string, Probe][] = [
  ["data-dir", dataDirCheck], ["database", dbCheck], ["port", portCheck], ["config", configCheck], ["assets", assetsCheck],
  ["runtime", runtimeCheck], ["oauth", oauthCheck], ["smtp", smtpCheck], ["base-url", baseUrlCheck],
];

/** Runs every probe; a probe that throws becomes a failed check instead of aborting the report. */
export async function runDoctor(config: AppConfig): Promise<Check[]> {
  return Promise.all(PROBES.map(async ([id, probe]) => {
    try {
      return await probe(config);
    } catch (e) {
      return fail(id, `check crashed: ${why(e)}`, "run with --verbose and report this");
    }
  }));
}

const paint = { ok: green, warn: yellow, fail: red } as const;

addCommand(
  { path: ["doctor"], summary: "Check data dir, database, migrations, port, config, assets, OAuth, SMTP and BASE_URL", examples: ["nguomong doctor", "nguomong doctor --json"] },
  async ({ config, json, color, io }) => {
    const checks = await runDoctor(config);
    const failed = checks.filter((c) => c.status === "fail");
    if (json) io.out(JSON.stringify({ ok: failed.length === 0, checks }, null, 2));
    else {
      for (const c of checks) {
        io.out(`${paint[c.status](color, c.status.toUpperCase().padEnd(4))} ${bold(color, c.id.padEnd(9))} ${c.detail}`);
        if (c.hint && c.status !== "ok") io.out(`     ${dim(color, `-> ${c.hint}`)}`);
      }
      io.out(failed.length ? `${failed.length} check(s) failed` : "no failures");
    }
    if (!failed.length) return 0;
    return failed.some((c) => c.unavailable) ? EXIT_UNAVAILABLE : 1;
  },
);
